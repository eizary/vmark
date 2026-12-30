import {
  BODY_BYTES,
  CHUNK_BITS,
  CHUNK_COUNT,
  MAX_CHUNK_VALUE,
  PAYLOAD_BYTES,
  PAYLOAD_VERSION,
  computeTag,
  deriveEncodingKey,
  deriveKeystream,
  equalBytes,
  xorBytes,
} from "./crypto";
import { parseKey } from "./keys";

export interface WatermarkPayload {
  version: number;
  flags: number;
  /** Numeric project serial (u32). */
  projectId: number;
  /** Numeric snippet serial (u32). */
  snippetId: number;
  /** Issue time in whole minutes since epoch (u32). */
  issuedAtMinutes: number;
  /** Per-project issuance counter (u16). */
  snippetSeq: number;
}

export interface EncodeResult {
  values: number[];
  payload: WatermarkPayload;
  tag: string;
}

/**
 * Scales applied to the raw 11 bit chunks so that the emitted integers look
 * like plausible tuning constants instead of a dense 0..2047 block.
 * A decoder simply tries every combination until the tag validates.
 */
export const AFFINE_SCALES = [1, 3, 5, 7];
export const AFFINE_OFFSETS = [0, 50, 120, 250, 400, 900];

export function packBody(payload: WatermarkPayload): Buffer {
  const body = Buffer.alloc(BODY_BYTES);
  body.writeUInt8(payload.version & 0xff, 0);
  body.writeUInt8(payload.flags & 0xff, 1);
  body.writeUInt32BE(payload.projectId >>> 0, 2);
  body.writeUInt32BE(payload.snippetId >>> 0, 6);
  body.writeUInt32BE(payload.issuedAtMinutes >>> 0, 10);
  body.writeUInt16BE(payload.snippetSeq & 0xffff, 14);
  return body;
}

export function unpackBody(body: Buffer): WatermarkPayload {
  return {
    version: body.readUInt8(0),
    flags: body.readUInt8(1),
    projectId: body.readUInt32BE(2),
    snippetId: body.readUInt32BE(6),
    issuedAtMinutes: body.readUInt32BE(10),
    snippetSeq: body.readUInt16BE(14),
  };
}

export function bytesToChunks(bytes: Buffer, count = CHUNK_COUNT): number[] {
  const values: number[] = [];
  for (let index = 0; index < count; index++) {
    let value = 0;
    for (let bit = 0; bit < CHUNK_BITS; bit++) {
      const position = index * CHUNK_BITS + bit;
      const byteIndex = position >> 3;
      const bitValue = (bytes[byteIndex] >> (7 - (position & 7))) & 1;
      value = (value << 1) | bitValue;
    }
    values.push(value);
  }
  return values;
}

export function chunksToBytes(values: number[], byteLength = PAYLOAD_BYTES): Buffer {
  const out = Buffer.alloc(byteLength);
  for (let index = 0; index < values.length; index++) {
    for (let bit = 0; bit < CHUNK_BITS; bit++) {
      const position = index * CHUNK_BITS + bit;
      if (position >= byteLength * 8) {
        return out;
      }
      const bitValue = (values[index] >> (CHUNK_BITS - 1 - bit)) & 1;
      if (bitValue) {
        out[position >> 3] |= 0x80 >> (position & 7);
      }
    }
  }
  return out;
}

function maskPayload(encodingKey: Buffer, body: Buffer, tag: Buffer): Buffer {
  const plain = Buffer.concat([body, tag]);
  return xorBytes(plain, deriveKeystream(encodingKey).subarray(0, PAYLOAD_BYTES));
}

function toDisplayValues(cipher: Buffer): number[] {
  const scale = AFFINE_SCALES[cipher[0] % AFFINE_SCALES.length];
  const offset = AFFINE_OFFSETS[cipher[1] % AFFINE_OFFSETS.length];
  return bytesToChunks(cipher).map((chunk) => scale * chunk + offset);
}

export function encodePayload(key: string | Buffer, payload: WatermarkPayload): EncodeResult {
  const keyBytes = typeof key === "string" ? parseKey(key) : key;
  const encodingKey = deriveEncodingKey(keyBytes);
  const body = packBody({ ...payload, version: PAYLOAD_VERSION, flags: 0 });
  const tag = computeTag(encodingKey, body);
  const cipher = maskPayload(encodingKey, body, tag);
  return {
    values: toDisplayValues(cipher),
    payload: unpackBody(body),
    tag: tag.toString("hex"),
  };
}

/**
 * Reverses the carrier values back into a payload. Returns null when the
 * values were not produced with this key, were altered, or are not a carrier.
 */
export function decodeValues(values: number[], key: string | Buffer): WatermarkPayload | null {
  if (values.length !== CHUNK_COUNT) {
    return null;
  }
  const keyBytes = typeof key === "string" ? parseKey(key) : key;
  const encodingKey = deriveEncodingKey(keyBytes);
  const keystream = deriveKeystream(encodingKey).subarray(0, PAYLOAD_BYTES);

  for (const scale of AFFINE_SCALES) {
    for (const offset of AFFINE_OFFSETS) {
      const chunks: number[] = [];
      let usable = true;
      for (const displayValue of values) {
        const shifted = displayValue - offset;
        if (shifted < 0 || shifted % scale !== 0) {
          usable = false;
          break;
        }
        const chunk = shifted / scale;
        if (chunk > MAX_CHUNK_VALUE) {
          usable = false;
          break;
        }
        chunks.push(chunk);
      }
      if (!usable) {
        continue;
      }
      const cipher = chunksToBytes(chunks);
      const plain = xorBytes(cipher, keystream);
      const body = plain.subarray(0, BODY_BYTES);
      const tag = plain.subarray(BODY_BYTES, PAYLOAD_BYTES);
      if (!equalBytes(tag, computeTag(encodingKey, body))) {
        continue;
      }
      const payload = unpackBody(body);
      if (payload.version !== PAYLOAD_VERSION || payload.flags !== 0) {
        continue;
      }
      return payload;
    }
  }
  return null;
}

export function issuedAtToMinutes(date: Date): number {
  return Math.floor(date.getTime() / 60000) >>> 0;
}

export function minutesToDate(minutes: number): Date {
  return new Date(minutes * 60000);
}
