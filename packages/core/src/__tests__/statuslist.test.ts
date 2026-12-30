import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sign } from "crypto";

import { generateLicenseKeyPair } from "../license";
import {
  STATUS_LIST_PREFIX,
  formatStatusList,
  isLicenseRevoked,
  parseStatusList,
  verifyStatusList,
} from "../statuslist";

const key = generateLicenseKeyPair();
const now = Math.floor(Date.now() / 1000);

function build(overrides: Partial<Parameters<typeof formatStatusList>[0]> = {}): string {
  return formatStatusList(
    {
      tid: "tenant-a",
      kid: key.kid,
      seq: now,
      iat: now,
      exp: now + 3600,
      revoked: [
        { lid: "LIC-0001", at: now - 60, reason: "refund" },
        { lid: "LIC-0002", at: now - 30 },
      ],
      ...overrides,
    },
    key.privateKeyPem
  );
}

describe("status list", () => {
  it("round trips through signing and verification", () => {
    const text = build();
    assert.ok(text.startsWith(`${STATUS_LIST_PREFIX}.`));

    const result = verifyStatusList(text, key.publicKeyPem);
    assert.equal(result.valid, true);
    assert.equal(result.reason, null);
    assert.equal(result.payload?.tid, "tenant-a");
    assert.equal(result.payload?.kid, key.kid);
    assert.equal(result.payload?.rev.length, 2);
  });

  it("parses the payload without checking the signature", () => {
    const parsed = parseStatusList(build());
    assert.equal(parsed?.rev[0].reason, "refund");
    assert.equal(parsed?.rev[1].reason, null);
  });

  it("finds revoked licences and ignores active ones", () => {
    const payload = parseStatusList(build());
    assert.equal(isLicenseRevoked(payload, "LIC-0001")?.reason, "refund");
    assert.equal(isLicenseRevoked(payload, "LIC-9999"), null);
    assert.equal(isLicenseRevoked(null, "LIC-0001"), null);
  });

  it("rejects text that is not a status list", () => {
    assert.equal(verifyStatusList("list of revoked licences", key.publicKeyPem).reason, "malformed");
    assert.equal(verifyStatusList(`${STATUS_LIST_PREFIX}.only-two`, key.publicKeyPem).reason, "malformed");
  });

  it("rejects a modified payload", () => {
    const parts = build().split(".");
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    payload.rev = [];
    const tampered = `${parts[0]}.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.${parts[2]}`;

    const result = verifyStatusList(tampered, key.publicKeyPem);
    assert.equal(result.valid, false);
    assert.equal(result.reason, "bad_signature");
    assert.equal(result.payload, null);
  });

  it("rejects a list signed by another key", () => {
    const stranger = generateLicenseKeyPair();
    assert.equal(verifyStatusList(build(), stranger.publicKeyPem).reason, "bad_signature");
  });

  it("reports a stale list as expired", () => {
    const text = build({ exp: now - 5 });
    const result = verifyStatusList(text, key.publicKeyPem);
    assert.equal(result.valid, false);
    assert.equal(result.reason, "expired");
    assert.equal(result.payload?.rev.length, 2);
  });

  it("rejects an unsupported version", () => {
    const text = build();
    const parts = text.split(".");
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    payload.v = 2;
    const resign = sign;
    const body = `${parts[0]}.${Buffer.from(JSON.stringify(payload)).toString("base64url")}`;
    const upgraded = `${body}.${resign(null, Buffer.from(body, "ascii"), key.privateKeyPem).toString("base64url")}`;

    assert.equal(verifyStatusList(upgraded, key.publicKeyPem).reason, "unsupported_version");
  });
});
