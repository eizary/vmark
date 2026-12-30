import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { decodeValues, encodePayload } from "../codec";
import { generateKey, maskKey, parseKey } from "../keys";
import { generateSnippet } from "../generate";
import { scanText } from "../scan";
import { LANGUAGES } from "../templates";

const key = generateKey();

describe("verification key", () => {
  it("round trips through the printable form", () => {
    const parsed = parseKey(key.text);
    assert.equal(parsed.length, 20);
    assert.deepEqual(parsed, key.raw);
  });

  it("accepts lowercase input without separators", () => {
    const loose = key.text.toLowerCase().replace(/-/g, " ");
    assert.deepEqual(parseKey(loose), key.raw);
  });

  it("masks itself for listings", () => {
    const masked = maskKey(key.text);
    assert.match(masked, /^VK-[0-9A-Z]{4}-\*\*\*\*-/);
    assert.ok(!masked.includes(key.text.slice(6, 10)));
  });

  it("rejects truncated keys", () => {
    assert.throws(() => parseKey("VK-1234-5678"));
  });
});

describe("carrier generation", () => {
  for (const language of LANGUAGES) {
    for (const variant of [0, 1, 2]) {
      it(`round trips ${language} variant ${variant}`, () => {
        const snippet = generateSnippet({
          language,
          key: key.text,
          projectId: 42,
          snippetId: 1000 + variant,
          snippetSeq: 3,
          variant,
        });

        assert.equal(snippet.values.length, 16);
        assert.ok(snippet.code.includes(String(snippet.values[0])));

        const result = scanText(snippet.code, [key.text]);
        assert.equal(result.hits.length, 1, "expected exactly one carrier");

        const hit = result.hits[0];
        assert.equal(hit.payload.projectId, 42);
        assert.equal(hit.payload.snippetId, 1000 + variant);
        assert.equal(hit.payload.snippetSeq, 3);
        assert.equal(hit.payload.version, 1);
      });
    }
  }

  it("produces code without protocol markers", () => {
    const snippet = generateSnippet({
      language: "typescript",
      key: key.text,
      projectId: 7,
      snippetId: 9,
      snippetSeq: 1,
    });
    assert.ok(!/vmark|watermark|license/i.test(snippet.code));
  });

  it("keeps every emitted value inside a plausible range", () => {
    const snippet = generateSnippet({
      language: "csharp",
      key: key.text,
      projectId: 1,
      snippetId: 2,
      snippetSeq: 1,
    });
    for (const value of snippet.values) {
      assert.ok(value >= 0 && value <= 16000, `unexpected value ${value}`);
    }
  });
});

describe("detection rules", () => {
  const snippet = generateSnippet({
    language: "python",
    key: key.text,
    projectId: 11,
    snippetId: 22,
    snippetSeq: 1,
  });

  it("ignores carriers when the wrong key is used", () => {
    const other = generateKey();
    const result = scanText(snippet.code, [other.text]);
    assert.equal(result.candidates, 1);
    assert.equal(result.hits.length, 0);
  });

  it("detects tampering", () => {
    const tampered = snippet.values.slice();
    tampered[5] = tampered[5] + 1;
    assert.equal(decodeValues(tampered, key.text), null);
  });

  it("rejects value lists of the wrong size", () => {
    assert.equal(decodeValues(snippet.values.slice(0, 10), key.text), null);
  });

  it("finds a carrier embedded in a larger file", () => {
    const file = `import os\n\n${snippet.code}\n\ndef main():\n    print(os.name)\n`;
    const result = scanText(file, [key.text]);
    assert.equal(result.hits.length, 1);
    assert.equal(result.hits[0].payload.snippetId, 22);
  });

  it("survives identifiers being renamed by a minifier", () => {
    const minified = snippet.code.replace(/[A-Za-z_][A-Za-z0-9_]{3,}/g, "a");
    const result = scanText(minified, [key.text]);
    assert.equal(result.hits.length, 1);
  });
});

describe("payload boundaries", () => {
  it("handles the largest representable identifiers", () => {
    const encoded = encodePayload(key.raw, {
      version: 1,
      flags: 0,
      projectId: 0xffffffff,
      snippetId: 0xffffffff,
      issuedAtMinutes: 0xffffffff,
      snippetSeq: 0xffff,
    });
    const decoded = decodeValues(encoded.values, key.raw);
    assert.deepEqual(decoded, {
      version: 1,
      flags: 0,
      projectId: 0xffffffff,
      snippetId: 0xffffffff,
      issuedAtMinutes: 0xffffffff,
      snippetSeq: 0xffff,
    });
  });

  it("rejects identifiers outside the payload range", () => {
    assert.throws(() =>
      generateSnippet({
        language: "java",
        key: key.text,
        projectId: -1,
        snippetId: 1,
        snippetSeq: 1,
      })
    );
  });
});
