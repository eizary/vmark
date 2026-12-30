import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sign } from "crypto";

import {
  LICENSE_PREFIX,
  formatLicense,
  generateLicenseKeyPair,
  licenseKeyId,
  parseLicense,
  verifyLicense,
} from "../license";

const key = generateLicenseKeyPair();
const now = Math.floor(Date.now() / 1000);

function issue(overrides: Partial<Parameters<typeof formatLicense>[0]> = {}): string {
  return formatLicense(
    {
      lid: "LIC-0001",
      tid: "tenant-a",
      pid: "project-a",
      features: ["desktop", "offline"],
      seats: 5,
      iat: now,
      exp: now + 3600,
      kid: key.kid,
      ...overrides,
    },
    key.privateKeyPem
  );
}

describe("licence keys", () => {
  it("derives the key id from the public half", () => {
    assert.equal(key.kid, licenseKeyId(key.publicKeyPem));
    assert.equal(key.kid.length, 16);
  });
});

describe("licence format", () => {
  it("round trips through signing and verification", () => {
    const text = issue();
    assert.ok(text.startsWith(`${LICENSE_PREFIX}.`));

    const result = verifyLicense(text, key.publicKeyPem);
    assert.equal(result.valid, true);
    assert.equal(result.reason, null);
    assert.equal(result.payload?.lid, "LIC-0001");
    assert.equal(result.payload?.tid, "tenant-a");
    assert.deepEqual(result.payload?.features, ["desktop", "offline"]);
    assert.equal(result.payload?.seats, 5);
  });

  it("exposes the payload without checking the signature", () => {
    const parsed = parseLicense(issue());
    assert.equal(parsed?.pid, "project-a");
    assert.equal(parsed?.kid, key.kid);
  });

  it("rejects text that is not a licence", () => {
    assert.equal(parseLicense("hello world"), null);
    assert.equal(verifyLicense("hello world", key.publicKeyPem).reason, "malformed");
    assert.equal(verifyLicense(`${LICENSE_PREFIX}.only-two-parts`, key.publicKeyPem).reason, "malformed");
  });

  it("rejects a modified payload", () => {
    const parts = issue().split(".");
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    payload.seats = 5000;
    const tampered = `${parts[0]}.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.${parts[2]}`;

    const result = verifyLicense(tampered, key.publicKeyPem);
    assert.equal(result.valid, false);
    assert.equal(result.reason, "bad_signature");
    assert.equal(result.payload, null);
  });

  it("rejects a modified signature", () => {
    const parts = issue().split(".");
    const signature = Buffer.from(parts[2], "base64url");
    signature[0] = signature[0] ^ 0xff;
    const tampered = `${parts[0]}.${parts[1]}.${signature.toString("base64url")}`;

    assert.equal(verifyLicense(tampered, key.publicKeyPem).reason, "bad_signature");
  });

  it("rejects a licence signed by another key", () => {
    const stranger = generateLicenseKeyPair();
    assert.equal(verifyLicense(issue(), stranger.publicKeyPem).reason, "bad_signature");
  });

  it("rejects malformed public keys", () => {
    assert.equal(verifyLicense(issue(), "not-a-pem").reason, "bad_signature");
  });

  it("rejects expired licences but keeps the payload", () => {
    const text = issue({ exp: now - 10 });
    const result = verifyLicense(text, key.publicKeyPem);
    assert.equal(result.valid, false);
    assert.equal(result.reason, "expired");
    assert.equal(result.payload?.lid, "LIC-0001");
  });

  it("enforces the fingerprint only when one is supplied", () => {
    const text = issue({ fp: "aa:bb:cc:dd" });
    assert.equal(verifyLicense(text, key.publicKeyPem).valid, true);
    assert.equal(verifyLicense(text, key.publicKeyPem, { fingerprint: "aabbccdd" }).valid, true);

    const result = verifyLicense(text, key.publicKeyPem, { fingerprint: "11223344" });
    assert.equal(result.valid, false);
    assert.equal(result.reason, "fingerprint_mismatch");
  });

  it("carries the application version and defaults it to null", () => {
    const withVersion = verifyLicense(issue({ av: "1.4.0" }), key.publicKeyPem);
    assert.equal(withVersion.payload?.av, "1.4.0");
    assert.equal(verifyLicense(issue(), key.publicKeyPem).payload?.av, null);
  });

  it("still verifies older licences that have no application version", () => {
    const parts = issue().split(".");
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    delete payload.av;
    const body = `${parts[0]}.${Buffer.from(JSON.stringify(payload)).toString("base64url")}`;
    const legacy = `${body}.${sign(null, Buffer.from(body, "ascii"), key.privateKeyPem).toString("base64url")}`;

    const result = verifyLicense(legacy, key.publicKeyPem);
    assert.equal(result.valid, true);
    assert.equal(result.payload?.av, null);
  });

  it("reports an unsupported version before checking the signature", () => {
    const payload = {
      v: 2,
      lid: "LIC-0002",
      tid: "tenant-a",
      pid: null,
      features: [],
      seats: 1,
      iat: now,
      exp: now + 3600,
      fp: null,
      kid: key.kid,
    };
    const body = `${LICENSE_PREFIX}.${Buffer.from(JSON.stringify(payload)).toString("base64url")}`;
    const text = `${body}.${sign(null, Buffer.from(body, "ascii"), key.privateKeyPem).toString("base64url")}`;

    assert.equal(verifyLicense(text, key.publicKeyPem).reason, "unsupported_version");
  });
});
