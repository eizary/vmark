/**
 * Builds the shared protocol vectors consumed by every VMark SDK.
 *
 * Signing keys are derived from fixed seeds so the file stays byte-for-byte
 * reproducible. They are test-only and must never be used in production.
 *
 * Usage:
 *   node scripts/generate-test-vectors.mjs           # rewrite the file
 *   node scripts/generate-test-vectors.mjs --check   # fail when it is stale
 */

import { createPrivateKey, createPublicKey, sign } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  formatLicense,
  formatStatusList,
  licenseKeyId,
  verifyLicense,
  verifyStatusList,
} from "@vmark/core";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "test-vectors", "protocol-vectors.json");
const NOW = 1800000000;
const DAY = 86400;
const TENANT = "TENANT-DEMO";
const PREFIX = "VM-LIC-1";
const LIST_PREFIX = "VM-LSL-1";

function keyPairFromSeed(seedHex) {
  const prefix = Buffer.from("302e020100300506032b657004220420", "hex");
  const privateKey = createPrivateKey({
    key: Buffer.concat([prefix, Buffer.from(seedHex, "hex")]),
    format: "der",
    type: "pkcs8",
  });
  const publicKey = createPublicKey(privateKey);
  return {
    privateKeyPem: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
  };
}

const active = keyPairFromSeed("11".repeat(32));
const retired = keyPairFromSeed("22".repeat(32));
const activeKid = licenseKeyId(active.publicKeyPem);
const retiredKid = licenseKeyId(retired.publicKeyPem);

function signLicensePayload(payload, privateKeyPem) {
  const body = `${PREFIX}.${Buffer.from(JSON.stringify(payload), "utf8").toString("base64url")}`;
  const signature = sign(null, Buffer.from(body, "ascii"), privateKeyPem);
  return `${body}.${signature.toString("base64url")}`;
}

function tamper(text) {
  const parts = text.split(".");
  const signature = parts[2];
  const first = signature[0];
  const replacement = first === "A" ? "B" : "A";
  parts[2] = `${replacement}${signature.slice(1)}`;
  return parts.join(".");
}

function licensePayload(overrides) {
  return {
    v: 1,
    lid: "LIC-VALID-0001",
    tid: TENANT,
    pid: null,
    features: ["pro", "export"],
    seats: 3,
    iat: NOW - DAY,
    exp: NOW + 365 * DAY,
    fp: null,
    kid: activeKid,
    av: null,
    ...overrides,
  };
}

function licenseVector(name, payloadOverrides, options, expect) {
  return {
    name,
    text: formatLicense(
      {
        lid: payloadOverrides.lid,
        tid: payloadOverrides.tid ?? TENANT,
        pid: payloadOverrides.pid ?? null,
        features: payloadOverrides.features ?? [],
        seats: payloadOverrides.seats ?? 1,
        iat: payloadOverrides.iat ?? NOW - DAY,
        exp: payloadOverrides.exp ?? NOW + 365 * DAY,
        fp: payloadOverrides.fp ?? null,
        kid: payloadOverrides.kid ?? activeKid,
        av: payloadOverrides.av ?? null,
      },
      payloadOverrides.kid === retiredKid ? retired.privateKeyPem : active.privateKeyPem
    ),
    options: { fingerprint: null, minimumVersion: null, statusList: null, ...options },
    expect: { valid: true, reason: null, ...expect },
  };
}

function statusList(lid, overrides = {}) {
  return formatStatusList(
    {
      tid: TENANT,
      kid: activeKid,
      seq: NOW,
      iat: NOW,
      exp: NOW + 7 * DAY,
      revoked: [{ lid, at: NOW - 3600, reason: "revoked" }],
      ...overrides,
    },
    active.privateKeyPem
  );
}

const badSignatureText = tamper(
  formatLicense(
    {
      lid: "LIC-BADSIG-0001",
      tid: TENANT,
      features: [],
      seats: 1,
      iat: NOW - DAY,
      exp: NOW + 30 * DAY,
      kid: activeKid,
    },
    active.privateKeyPem
  )
);

const unsupported = licensePayload({ lid: "LIC-V2-0001", v: 2 });

const vectors = [
  licenseVector("valid-basic", { lid: "LIC-VALID-0001" }, {}, { lid: "LIC-VALID-0001" }),
  licenseVector(
    "valid-normalized-fingerprint",
    { lid: "LIC-VALID-0002", fp: "ab:cd-ef12" },
    { fingerprint: "AB CD EF12" },
    { lid: "LIC-VALID-0002" }
  ),
  licenseVector("expired", { lid: "LIC-EXPIRED-0001", exp: NOW - 60 }, {}, { valid: false, reason: "expired" }),
  {
    name: "bad-signature",
    text: badSignatureText,
    options: { fingerprint: null, minimumVersion: null, statusList: null },
    expect: { valid: false, reason: "bad_signature" },
  },
  {
    name: "malformed",
    text: "not-a-license",
    options: { fingerprint: null, minimumVersion: null, statusList: null },
    expect: { valid: false, reason: "malformed" },
  },
  {
    name: "unsupported-version",
    text: signLicensePayload(unsupported, active.privateKeyPem),
    options: { fingerprint: null, minimumVersion: null, statusList: null },
    expect: { valid: false, reason: "unsupported_version" },
  },
  licenseVector(
    "fingerprint-mismatch",
    { lid: "LIC-FP-0001", fp: "machine-a" },
    { fingerprint: "machine-b" },
    { valid: false, reason: "fingerprint_mismatch" }
  ),
  licenseVector(
    "version-too-old",
    { lid: "LIC-VERSION-0001", av: "1.4.0" },
    { minimumVersion: "1.5.0" },
    { valid: false, reason: "version_too_old" }
  ),
  licenseVector(
    "version-numeric-order",
    { lid: "LIC-VERSION-0002", av: "1.10.0" },
    { minimumVersion: "1.9.9" },
    { lid: "LIC-VERSION-0002", av: "1.10.0" }
  ),
  licenseVector(
    "retired-key-still-valid",
    { lid: "LIC-RETIRED-0001", kid: retiredKid },
    {},
    { lid: "LIC-RETIRED-0001" }
  ),
  licenseVector(
    "revoked",
    { lid: "LIC-REVOKED-0001" },
    { statusList: statusList("LIC-REVOKED-0001") },
    { valid: false, reason: "revoked" }
  ),
  licenseVector(
    "status-list-expired",
    { lid: "LIC-REVOKED-0002" },
    { statusList: statusList("LIC-REVOKED-0002", { exp: NOW - 60 }) },
    { valid: false, reason: "status_list_expired" }
  ),
  licenseVector(
    "status-list-bad-signature",
    { lid: "LIC-REVOKED-0003" },
    { statusList: tamper(statusList("LIC-REVOKED-0003")) },
    { valid: false, reason: "status_list_bad_signature" }
  ),
  licenseVector(
    "workspace-mismatch",
    { lid: "LIC-REVOKED-0004" },
    { statusList: statusList("LIC-REVOKED-0004", { tid: "TENANT-OTHER" }) },
    { valid: false, reason: "workspace_mismatch" }
  ),
  licenseVector(
    "clean-status-list",
    { lid: "LIC-CLEAN-0001" },
    { statusList: statusList("LIC-OTHER-0001") },
    { lid: "LIC-CLEAN-0001" }
  ),
  {
    name: "status-list-malformed",
    text: formatLicense(
      {
        lid: "LIC-CLEAN-0002",
        tid: TENANT,
        features: [],
        seats: 1,
        iat: NOW - DAY,
        exp: NOW + 30 * DAY,
        kid: activeKid,
      },
      active.privateKeyPem
    ),
    options: { fingerprint: null, minimumVersion: null, statusList: "VM-LSL-1.zzz.zzz" },
    expect: { valid: false, reason: "status_list_malformed" },
  },
];

function compareVersions(left, right) {
  const a = left.split(".").map((part) => Number(part) || 0);
  const b = right.split(".").map((part) => Number(part) || 0);
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const diff = (a[index] ?? 0) - (b[index] ?? 0);
    if (diff !== 0) {
      return diff > 0 ? 1 : -1;
    }
  }
  return 0;
}

const keysByKid = {
  [activeKid]: active.publicKeyPem,
  [retiredKid]: retired.publicKeyPem,
};

function evaluate(vector) {
  const parts = vector.text.trim().split(".");
  if (parts.length !== 3 || parts[0] !== PREFIX) {
    return { valid: false, reason: "malformed", payload: null };
  }

  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return { valid: false, reason: "malformed", payload: null };
  }
  if (parsed.v !== 1) {
    return { valid: false, reason: "unsupported_version", payload: parsed };
  }

  const result = verifyLicense(vector.text, keysByKid[parsed.kid], {
    fingerprint: vector.options.fingerprint,
    now: NOW,
  });
  if (!result.valid) {
    return { valid: false, reason: result.reason, payload: result.payload };
  }

  const payload = result.payload;
  if (payload.av && vector.options.minimumVersion) {
    if (compareVersions(payload.av, vector.options.minimumVersion) < 0) {
      return { valid: false, reason: "version_too_old", payload };
    }
  }

  if (vector.options.statusList) {
    const listParts = vector.options.statusList.trim().split(".");
    if (listParts.length !== 3 || listParts[0] !== LIST_PREFIX) {
      return { valid: false, reason: "status_list_malformed", payload };
    }
    let listPayload;
    try {
      listPayload = JSON.parse(Buffer.from(listParts[1], "base64url").toString("utf8"));
    } catch {
      return { valid: false, reason: "status_list_malformed", payload };
    }
    if (listPayload.v !== 1) {
      return { valid: false, reason: "status_list_malformed", payload };
    }
    const listResult = verifyStatusList(vector.options.statusList, keysByKid[listPayload.kid], { now: NOW });
    if (!listResult.valid) {
      const reason =
        listResult.reason === "bad_signature"
          ? "status_list_bad_signature"
          : listResult.reason === "expired"
            ? "status_list_expired"
            : "status_list_malformed";
      return { valid: false, reason, payload };
    }
    if (listResult.payload.tid !== payload.tid) {
      return { valid: false, reason: "workspace_mismatch", payload };
    }
    if (listResult.payload.rev.some((entry) => entry.lid === payload.lid)) {
      return { valid: false, reason: "revoked", payload };
    }
  }

  return { valid: true, reason: null, payload };
}

for (const vector of vectors) {
  const actual = evaluate(vector);
  const expected = vector.expect;
  if (actual.valid !== expected.valid || (actual.reason ?? null) !== (expected.reason ?? null)) {
    throw new Error(
      `Vector ${vector.name} expected ${expected.valid}/${expected.reason}, got ${actual.valid}/${actual.reason}`
    );
  }
  if (expected.lid && actual.payload?.lid !== expected.lid) {
    throw new Error(`Vector ${vector.name} expected lid ${expected.lid}`);
  }
  if (expected.av !== undefined && actual.payload?.av !== expected.av) {
    throw new Error(`Vector ${vector.name} expected av ${expected.av}`);
  }
}

const document = {
  protocol: "vmark-license/1",
  note: "Shared protocol vectors for every VMark SDK. The signing seeds are test-only.",
  now: NOW,
  keys: [
    { kid: activeKid, role: "active", publicKey: active.publicKeyPem, privateKey: active.privateKeyPem },
    { kid: retiredKid, role: "retired", publicKey: retired.publicKeyPem, privateKey: retired.privateKeyPem },
  ],
  licenses: vectors,
};

const text = `${JSON.stringify(document, null, 2)}\n`;
const check = process.argv.includes("--check");

if (check) {
  const existing = await readFile(OUT, "utf8");
  if (existing !== text) {
    throw new Error("test-vectors/protocol-vectors.json is stale; run node scripts/generate-test-vectors.mjs");
  }
  console.log(`Protocol vectors match (${vectors.length} cases)`);
} else {
  await mkdir(path.dirname(OUT), { recursive: true });
  await writeFile(OUT, text, "utf8");
  console.log(`Wrote ${path.relative(ROOT, OUT)} with ${vectors.length} cases`);
}
