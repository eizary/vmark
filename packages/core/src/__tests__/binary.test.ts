import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { encodePayload, issuedAtToMinutes } from "../codec";
import { generateKey } from "../keys";
import {
  detectArtifactFormat,
  extractBinaryCandidates,
  extractDotNetCandidates,
  extractJavaCandidates,
  extractPythonCandidates,
  extractRawCandidates,
  scanBinary,
} from "../binary";

const key = generateKey();
const otherKey = generateKey();

const encoded = encodePayload(key.text, {
  version: 1,
  flags: 0,
  projectId: 77,
  snippetId: 4102,
  issuedAtMinutes: issuedAtToMinutes(new Date("2026-02-03T04:05:00Z")),
  snippetSeq: 9,
});

const values = encoded.values;

function ilIntrinsic(value: number): Buffer {
  if (value >= 0 && value <= 8) {
    return Buffer.from([0x16 + value]);
  }
  if (value >= 0 && value <= 127) {
    return Buffer.from([0x1f, value]);
  }
  const out = Buffer.alloc(5);
  out[0] = 0x20;
  out.writeInt32LE(value, 1);
  return out;
}

function javaIntrinsic(value: number): Buffer {
  if (value >= -1 && value <= 5) {
    return Buffer.from([0x03 + value]);
  }
  if (value >= -128 && value <= 127) {
    return Buffer.from([0x10, value & 0xff]);
  }
  const out = Buffer.alloc(3);
  out[0] = 0x11;
  out.writeInt16BE(value, 1);
  return out;
}

function buildDotNetAssembly(list: number[]): Buffer {
  const parts: Buffer[] = [Buffer.from("MZsome-pe-header-bytes", "latin1")];
  for (let index = 0; index < list.length; index++) {
    parts.push(
      Buffer.from([0x25]),
      ilIntrinsic(index),
      ilIntrinsic(list[index]),
      Buffer.from([0x9e])
    );
  }
  parts.push(Buffer.from([0x80, 0x00, 0x00, 0x00, 0x01]));
  return Buffer.concat(parts);
}

function buildJavaClass(list: number[]): Buffer {
  const parts: Buffer[] = [Buffer.from([0xca, 0xfe, 0xba, 0xbe, 0x00, 0x00, 0x00, 0x34])];
  parts.push(Buffer.from([0x10, 0x10, 0xbc, 0x0a])); // bipush 16, newarray int
  for (let index = 0; index < list.length; index++) {
    parts.push(
      Buffer.from([0x59]),
      javaIntrinsic(index),
      javaIntrinsic(list[index]),
      Buffer.from([0x4f])
    );
  }
  parts.push(Buffer.from([0xb3, 0x00, 0x01]));
  return Buffer.concat(parts);
}

function buildPythonModule(list: number[], refFlag = true): Buffer {
  const flag = refFlag ? 0x80 : 0x00;
  const parts: Buffer[] = [Buffer.from([0xcb, 0x0d, 0x0d, 0x0a, 0x00, 0x00, 0x00, 0x00])];
  parts.push(Buffer.from([0x29 | flag, list.length]));
  for (const value of list) {
    const entry = Buffer.alloc(5);
    entry[0] = 0x69 | flag;
    entry.writeInt32LE(value, 1);
    parts.push(entry);
  }
  parts.push(Buffer.from([0x4e]));
  return Buffer.concat(parts);
}

/** Mirrors CPython 3.12: type codes carry the reference flag, repeats are back referenced. */
function buildPythonModuleWithRefs(list: number[], refPositions: number[]): Buffer {
  const parts: Buffer[] = [Buffer.from([0xcb, 0x0d, 0x0d, 0x0a, 0x00, 0x00, 0x00, 0x00])];
  const smallTuple = list.length <= 0xff;
  parts.push(
    smallTuple
      ? Buffer.from([0xa9, list.length])
      : Buffer.from([0xa8, 0x10, 0x00, 0x00, 0x00])
  );
  for (let index = 0; index < list.length; index++) {
    const entry = Buffer.alloc(5);
    entry[0] = refPositions.includes(index) ? 0xf2 : 0xe9;
    entry.writeInt32LE(refPositions.includes(index) ? index : list[index], 1);
    parts.push(entry);
  }
  return Buffer.concat(parts);
}

function buildNativeBlob(list: number[]): Buffer {
  const head = Buffer.alloc(24, 0x41);
  const body = Buffer.alloc(list.length * 4);
  for (let index = 0; index < list.length; index++) {
    body.writeInt32LE(list[index], index * 4);
  }
  return Buffer.concat([head, body, Buffer.alloc(8, 0x42)]);
}

describe("artifact detection", () => {
  it("recognises the container formats", () => {
    assert.equal(detectArtifactFormat(buildJavaClass(values)), "java");
    assert.equal(detectArtifactFormat(buildPythonModule(values)), "python");
    assert.equal(detectArtifactFormat(buildDotNetAssembly(values)), "dotnet");
    assert.equal(detectArtifactFormat(Buffer.from("plain text")), null);
  });
});

describe("binary carrier extraction", () => {
  it("reads the .NET instruction sequence", () => {
    const candidates = extractDotNetCandidates(buildDotNetAssembly(values));
    assert.equal(candidates.length, 1);
    assert.deepEqual(candidates[0].values, values);
  });

  it("resolves back references for repeated integers", () => {
    const duplicated = values.slice();
    duplicated[15] = duplicated[5];
    const candidates = extractPythonCandidates(buildPythonModuleWithRefs(duplicated, [15]));
    const match = candidates.find(
      (candidate) => candidate.values.join(",") === duplicated.join(",")
    );
    assert.ok(match, "expected the referenced value to be reconstructed");
  });

  it("reads the Java instruction sequence", () => {
    const candidates = extractJavaCandidates(buildJavaClass(values));
    assert.equal(candidates.length, 1);
    assert.deepEqual(candidates[0].values, values);
  });

  it("reads the Python marshal tuple", () => {
    for (const refFlag of [true, false]) {
      const candidates = extractPythonCandidates(buildPythonModule(values, refFlag));
      assert.equal(candidates.length, 1);
      assert.deepEqual(candidates[0].values, values);
    }
  });

  it("reads a packed native blob", () => {
    const candidates = extractRawCandidates(buildNativeBlob(values));
    assert.equal(candidates.length, 1);
    assert.deepEqual(candidates[0].values, values);
  });

  it("ignores constant runs such as zero filled sections", () => {
    assert.equal(extractRawCandidates(Buffer.alloc(256)).length, 0);
  });

  it("combines every extractor without duplicates", () => {
    const candidates = extractBinaryCandidates(buildDotNetAssembly(values));
    assert.ok(candidates.length >= 1);
    const keys = new Set(candidates.map((item) => item.format));
    assert.ok(keys.has("dotnet"));
  });
});

describe("binary scanning", () => {
  const artifacts: Array<[string, Buffer]> = [
    [".NET assembly", buildDotNetAssembly(values)],
    ["Java class", buildJavaClass(values)],
    ["Python module", buildPythonModule(values)],
    ["legacy Python module", buildPythonModule(values, false)],
    ["native blob", buildNativeBlob(values)],
  ];

  for (const [label, buffer] of artifacts) {
    it(`finds the carrier in a ${label}`, () => {
      const result = scanBinary(buffer, [key.text]);
      assert.equal(result.hits.length, 1, "expected exactly one carrier");
      const hit = result.hits[0];
      assert.equal(hit.payload.projectId, 77);
      assert.equal(hit.payload.snippetId, 4102);
      assert.equal(hit.payload.snippetSeq, 9);
      assert.deepEqual(hit.values, values);
    });

    it(`rejects a ${label} when the key does not match`, () => {
      const result = scanBinary(buffer, [otherKey.text]);
      assert.equal(result.hits.length, 0);
    });
  }

  it("reports no candidates when no key is supplied", () => {
    const result = scanBinary(buildNativeBlob(values), []);
    assert.equal(result.hits.length, 0);
    assert.ok(result.candidates >= 1);
  });

  it("rejects an artifact whose carrier was altered", () => {
    const tampered = buildNativeBlob(values);
    const offset = 24 + 5 * 4;
    tampered.writeInt32LE(values[5] + 7, offset);
    assert.equal(scanBinary(tampered, [key.text]).hits.length, 0);
  });

  it("tries every supplied key", () => {
    const result = scanBinary(buildDotNetAssembly(values), [otherKey.text, key.text]);
    assert.equal(result.hits.length, 1);
    assert.equal(result.hits[0].keyIndex, 1);
  });

  it("finds a carrier whose values repeat", () => {
    let repeated: number[] | null = null;
    let snippetId = 0;
    for (let candidate = 1; candidate <= 5000 && repeated === null; candidate++) {
      const probe = encodePayload(key.text, {
        version: 1,
        flags: 0,
        projectId: 77,
        snippetId: candidate,
        issuedAtMinutes: issuedAtToMinutes(new Date("2026-02-03T04:05:00Z")),
        snippetSeq: 9,
      });
      if (new Set(probe.values).size < probe.values.length) {
        repeated = probe.values;
        snippetId = candidate;
      }
    }
    assert.ok(repeated, "expected a payload that repeats a value");

    const refs: number[] = [];
    const seen = new Set<number>();
    repeated.forEach((value, index) => {
      if (seen.has(value)) {
        refs.push(index);
      } else {
        seen.add(value);
      }
    });

    const result = scanBinary(buildPythonModuleWithRefs(repeated, refs), [key.text]);
    assert.equal(result.hits.length, 1);
    assert.deepEqual(result.hits[0].values, repeated);
    assert.equal(result.hits[0].payload.snippetId, snippetId);
  });
});
