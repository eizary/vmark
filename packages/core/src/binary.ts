import { CHUNK_COUNT } from "./crypto";
import { WatermarkPayload, decodeValues } from "./codec";
import { tryParseKey } from "./keys";

/**
 * Highest integer a carrier can contain: the largest affine scale applied to
 * the largest 11 bit chunk plus the largest offset.
 */
const PLAUSIBLE_MAX = 7 * 2047 + 900;

const MAX_CANDIDATES = 20000;

export type ArtifactFormat = "dotnet" | "java" | "python" | "raw";

export interface BinaryCandidate {
  values: number[];
  offset: number;
  format: ArtifactFormat;
}

export interface BinaryScanHit extends BinaryCandidate {
  payload: WatermarkPayload;
  keyIndex: number;
}

export interface BinaryScanResult {
  candidates: number;
  hits: BinaryScanHit[];
}

function isPlausible(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= PLAUSIBLE_MAX;
}

function readInt32LE(buffer: Buffer, offset: number): number {
  return buffer.readInt32LE(offset);
}

function isConstant(values: number[]): boolean {
  const first = values[0];
  for (let index = 1; index < values.length; index++) {
    if (values[index] !== first) {
      return false;
    }
  }
  return true;
}

function pushCandidate(
  target: BinaryCandidate[],
  values: number[],
  offset: number,
  format: ArtifactFormat
): void {
  if (target.length >= MAX_CANDIDATES) {
    return;
  }
  if (values.length !== CHUNK_COUNT || isConstant(values)) {
    return;
  }
  target.push({ values, offset, format });
}

/**
 * .NET assemblies store a constant integer array as one `dup; ldc.i4 index;
 * ldc.i4 value; stelem.i4` group per element, so the values stay readable in
 * the IL stream inside the built .dll or .exe.
 */
export function extractDotNetCandidates(buffer: Buffer): BinaryCandidate[] {
  const candidates: BinaryCandidate[] = [];
  const DUP = 0x25;
  const STELEM_I4 = 0x9e;

  const readIntrinsic = (position: number): { value: number; next: number } | null => {
    if (position >= buffer.length) {
      return null;
    }
    const opcode = buffer[position];
    if (opcode >= 0x16 && opcode <= 0x1e) {
      return { value: opcode - 0x16, next: position + 1 };
    }
    if (opcode === 0x1f && position + 1 < buffer.length) {
      const raw = buffer.readInt8(position + 1);
      return { value: raw, next: position + 2 };
    }
    if (opcode === 0x20 && position + 4 < buffer.length) {
      return { value: readInt32LE(buffer, position + 1), next: position + 5 };
    }
    return null;
  };

  for (let start = 0; start + 6 < buffer.length; start++) {
    if (buffer[start] !== DUP) {
      continue;
    }
    let position = start;
    const values: number[] = [];
    let ok = true;

    for (let index = 0; index < CHUNK_COUNT; index++) {
      if (position >= buffer.length || buffer[position] !== DUP) {
        ok = false;
        break;
      }
      const indexValue = readIntrinsic(position + 1);
      if (!indexValue || indexValue.value !== index) {
        ok = false;
        break;
      }
      const value = readIntrinsic(indexValue.next);
      if (!value || !isPlausible(value.value)) {
        ok = false;
        break;
      }
      if (value.next >= buffer.length || buffer[value.next] !== STELEM_I4) {
        ok = false;
        break;
      }
      values.push(value.value);
      position = value.next + 1;
    }

    if (ok) {
      pushCandidate(candidates, values, start, "dotnet");
    }
  }

  return candidates;
}

/**
 * Java class files build an `int[]` with `dup; <index>; <value>; iastore`
 * where the value is pushed with `sipush` (2 byte big endian).
 */
export function extractJavaCandidates(buffer: Buffer): BinaryCandidate[] {
  const candidates: BinaryCandidate[] = [];
  const DUP = 0x59;
  const IASTORE = 0x4f;

  const readIntrinsic = (position: number): { value: number; next: number } | null => {
    if (position >= buffer.length) {
      return null;
    }
    const opcode = buffer[position];
    if (opcode === 0x02) {
      return { value: -1, next: position + 1 };
    }
    if (opcode >= 0x03 && opcode <= 0x08) {
      return { value: opcode - 0x03, next: position + 1 };
    }
    if (opcode === 0x10 && position + 1 < buffer.length) {
      return { value: buffer.readInt8(position + 1), next: position + 2 };
    }
    if (opcode === 0x11 && position + 2 < buffer.length) {
      return { value: buffer.readInt16BE(position + 1), next: position + 3 };
    }
    return null;
  };

  for (let start = 0; start + 6 < buffer.length; start++) {
    if (buffer[start] !== DUP) {
      continue;
    }
    let position = start;
    const values: number[] = [];
    let ok = true;

    for (let index = 0; index < CHUNK_COUNT; index++) {
      if (position >= buffer.length || buffer[position] !== DUP) {
        ok = false;
        break;
      }
      const indexValue = readIntrinsic(position + 1);
      if (!indexValue || indexValue.value !== index) {
        ok = false;
        break;
      }
      const value = readIntrinsic(indexValue.next);
      if (!value || !isPlausible(value.value)) {
        ok = false;
        break;
      }
      if (value.next >= buffer.length || buffer[value.next] !== IASTORE) {
        ok = false;
        break;
      }
      values.push(value.value);
      position = value.next + 1;
    }

    if (ok) {
      pushCandidate(candidates, values, start, "java");
    }
  }

  return candidates;
}

/**
 * A repeated integer is stored once and back referenced afterwards, so a
 * carrier entry can be a reference instead of a literal. Expanding every
 * reference over the values seen earlier in the same tuple covers that case
 * without decoding the whole module.
 */
function expandReferences(partial: Array<number | null>): number[][] {
  const missing = partial.filter((value) => value === null).length;
  if (missing === 0) {
    return [partial as number[]];
  }
  if (missing > 2) {
    return [];
  }

  const results: number[][] = [];
  const build = (index: number, accumulator: number[]): void => {
    if (index === partial.length) {
      results.push(accumulator.slice());
      return;
    }
    const slot = partial[index];
    if (slot !== null) {
      accumulator.push(slot);
      build(index + 1, accumulator);
      accumulator.pop();
      return;
    }
    for (let earlier = 0; earlier < index; earlier++) {
      accumulator.push(accumulator[earlier]);
      build(index + 1, accumulator);
      accumulator.pop();
    }
  };
  build(0, []);
  return results;
}

/**
 * Compiled Python modules keep constants in a marshal blob: a tuple header
 * followed by one 4 byte little endian field per integer. Marshal sets the
 * reference flag (0x80) on most type codes, so the code is compared with the
 * flag masked out.
 */
export function extractPythonCandidates(buffer: Buffer): BinaryCandidate[] {
  const candidates: BinaryCandidate[] = [];
  const INT = 0x69;
  const REF = 0x72;
  const TUPLE = 0x28;
  const SMALL_TUPLE = 0x29;
  const REF_FLAG_MASK = 0x7f;

  const bodyLength = CHUNK_COUNT * 5;

  for (let start = 0; start + bodyLength + 1 <= buffer.length; start++) {
    let position = start;
    const header = buffer[start] & REF_FLAG_MASK;
    if (header === TUPLE) {
      const size = readInt32LE(buffer, start + 1);
      if (size !== CHUNK_COUNT) {
        continue;
      }
      position = start + 5;
    } else if (header === SMALL_TUPLE) {
      const size = buffer.readUInt8(start + 1);
      if (size !== CHUNK_COUNT) {
        continue;
      }
      position = start + 2;
    } else {
      continue;
    }

    if (position + bodyLength > buffer.length) {
      continue;
    }

    const partial: Array<number | null> = [];
    let ok = true;
    for (let index = 0; index < CHUNK_COUNT; index++) {
      const cursor = position + index * 5;
      const code = buffer[cursor] & REF_FLAG_MASK;
      if (code === REF) {
        partial.push(null);
        continue;
      }
      if (code !== INT) {
        ok = false;
        break;
      }
      const value = readInt32LE(buffer, cursor + 1);
      if (!isPlausible(value)) {
        ok = false;
        break;
      }
      partial.push(value);
    }

    if (!ok) {
      continue;
    }

    for (const values of expandReferences(partial)) {
      pushCandidate(candidates, values, start, "python");
    }
  }

  return candidates;
}

/**
 * Last resort: sixteen little endian 32 bit fields laid out back to back.
 * This is how a carrier ends up in data sections, resource blobs or
 * hand written native code.
 */
export function extractRawCandidates(buffer: Buffer): BinaryCandidate[] {
  const candidates: BinaryCandidate[] = [];
  const span = CHUNK_COUNT * 4;
  if (buffer.length < span) {
    return candidates;
  }
  const plausible = new Uint8Array(buffer.length - 3);

  for (let position = 0; position + 4 <= buffer.length; position++) {
    if (isPlausible(readInt32LE(buffer, position))) {
      plausible[position] = 1;
    }
  }

  for (let start = 0; start + span <= buffer.length; start++) {
    let ok = true;
    const values: number[] = [];
    for (let index = 0; index < CHUNK_COUNT; index++) {
      const cursor = start + index * 4;
      if (!plausible[cursor]) {
        ok = false;
        break;
      }
      values.push(readInt32LE(buffer, cursor));
    }
    if (ok) {
      pushCandidate(candidates, values, start, "raw");
    }
  }

  return candidates;
}

export function extractBinaryCandidates(buffer: Buffer): BinaryCandidate[] {
  const candidates: BinaryCandidate[] = [];
  const seen = new Set<string>();

  for (const extractor of [
    extractDotNetCandidates,
    extractJavaCandidates,
    extractPythonCandidates,
    extractRawCandidates,
  ]) {
    for (const candidate of extractor(buffer)) {
      const signature = `${candidate.format}:${candidate.offset}:${candidate.values.join(",")}`;
      if (seen.has(signature)) {
        continue;
      }
      seen.add(signature);
      candidates.push(candidate);
    }
  }

  return candidates;
}

/**
 * Finds carriers inside compiled artifacts. Only the key used to issue the
 * carrier can turn a candidate back into a readable payload.
 */
export function scanBinary(buffer: Buffer, keys: Array<string | Buffer>): BinaryScanResult {
  const keyBytes = keys
    .map((key) => (typeof key === "string" ? tryParseKey(key) : key))
    .filter((key): key is Buffer => key !== null && key !== undefined);

  const candidates = extractBinaryCandidates(buffer);
  if (keyBytes.length === 0) {
    return { candidates: candidates.length, hits: [] };
  }

  const hits: BinaryScanHit[] = [];
  for (const candidate of candidates) {
    for (let keyIndex = 0; keyIndex < keyBytes.length; keyIndex++) {
      const payload = decodeValues(candidate.values, keyBytes[keyIndex]);
      if (payload) {
        hits.push({ ...candidate, payload, keyIndex });
        break;
      }
    }
  }

  return { candidates: candidates.length, hits };
}

/** Identifies the artifact family from its magic bytes. */
export function detectArtifactFormat(buffer: Buffer): ArtifactFormat | null {
  if (buffer.length >= 4 && buffer.readUInt32BE(0) === 0xcafebabe) {
    return "java";
  }
  if (buffer.length >= 4 && buffer[2] === 0x0d && buffer[3] === 0x0a) {
    return "python";
  }
  if (buffer.length >= 2 && buffer[0] === 0x4d && buffer[1] === 0x5a) {
    return "dotnet";
  }
  return null;
}
