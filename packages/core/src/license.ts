import { createHash, generateKeyPairSync, sign, verify } from "crypto";

/** Textual envelope of a signed licence: prefix.payload.signature. */
export const LICENSE_PREFIX = "VM-LIC-1";
export const LICENSE_VERSION = 1;

export interface LicensePayload {
  v: number;
  /** Licence id, unique per signed document. */
  lid: string;
  /** Tenant that issued the licence. */
  tid: string;
  /** Optional project the licence belongs to. */
  pid: string | null;
  features: string[];
  seats: number;
  /** Issued at, unix seconds. */
  iat: number;
  /** Expires at, unix seconds. */
  exp: number;
  /** Optional machine fingerprint the licence is locked to. */
  fp: string | null;
  /** Id of the signing key, so a verifier can pick the matching public key. */
  kid: string;
  /** Optional application version the licence was issued for. */
  av?: string | null;
}

export interface GenerateLicenseInput {
  lid: string;
  tid: string;
  pid?: string | null;
  features?: string[];
  seats?: number;
  iat?: number;
  exp: number;
  fp?: string | null;
  kid: string;
  av?: string | null;
}

export type LicenseFailureReason =
  | "malformed"
  | "unsupported_version"
  | "bad_signature"
  | "expired"
  | "fingerprint_mismatch";

export interface LicenseVerification {
  valid: boolean;
  reason: LicenseFailureReason | null;
  payload: LicensePayload | null;
}

export interface LicenseKeyPair {
  publicKeyPem: string;
  privateKeyPem: string;
  kid: string;
}

/** Short stable id of a signing key, derived from its public half. */
export function licenseKeyId(publicKeyPem: string): string {
  return createHash("sha256").update(publicKeyPem.trim()).digest("hex").slice(0, 16);
}

export function generateLicenseKeyPair(): LicenseKeyPair {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const publicKeyPem = publicKey.export({ type: "spki", format: "pem" }).toString();
  const privateKeyPem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  return { publicKeyPem, privateKeyPem, kid: licenseKeyId(publicKeyPem) };
}

function normalizeFingerprint(value: string): string {
  return value.trim().toLowerCase().replace(/[^0-9a-z]/g, "");
}

function toPayload(input: GenerateLicenseInput): LicensePayload {
  return {
    v: LICENSE_VERSION,
    lid: input.lid,
    tid: input.tid,
    pid: input.pid ?? null,
    features: input.features ?? [],
    seats: input.seats ?? 1,
    iat: input.iat ?? Math.floor(Date.now() / 1000),
    exp: input.exp,
    fp: input.fp ?? null,
    kid: input.kid,
    av: input.av ?? null,
  };
}

/** Older licences predate the application version field. */
function normalizePayload(payload: LicensePayload): LicensePayload {
  return { ...payload, av: payload.av ?? null };
}

/** Signs a licence payload and returns the transferable licence text. */
export function formatLicense(input: GenerateLicenseInput, privateKeyPem: string): string {
  const payload = toPayload(input);
  const body = `${LICENSE_PREFIX}.${Buffer.from(JSON.stringify(payload), "utf8").toString("base64url")}`;
  const signature = sign(null, Buffer.from(body, "ascii"), privateKeyPem);
  return `${body}.${signature.toString("base64url")}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPayload(value: unknown): value is LicensePayload {
  if (!isRecord(value)) {
    return false;
  }
  if (
    typeof value.v !== "number" ||
    typeof value.lid !== "string" ||
    typeof value.tid !== "string" ||
    typeof value.kid !== "string" ||
    typeof value.exp !== "number" ||
    typeof value.iat !== "number" ||
    typeof value.seats !== "number"
  ) {
    return false;
  }
  if (value.pid !== null && typeof value.pid !== "string") {
    return false;
  }
  if (value.fp !== null && typeof value.fp !== "string") {
    return false;
  }
  if (value.av !== undefined && value.av !== null && typeof value.av !== "string") {
    return false;
  }
  return Array.isArray(value.features) && value.features.every((entry) => typeof entry === "string");
}

function splitLicense(text: string): string[] | null {
  const parts = text.trim().split(".");
  if (parts.length !== 3 || parts[0] !== LICENSE_PREFIX) {
    return null;
  }
  return parts;
}

/** Returns the payload of a licence without checking the signature. */
export function parseLicense(text: string): LicensePayload | null {
  const parts = splitLicense(text);
  if (!parts) {
    return null;
  }
  try {
    const decoded: unknown = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    return isPayload(decoded) ? normalizePayload(decoded) : null;
  } catch {
    return null;
  }
}

function reject(reason: LicenseFailureReason, payload: LicensePayload | null = null): LicenseVerification {
  return { valid: false, reason, payload };
}

/**
 * Verifies a licence offline with the public half of the signing key.
 * A fingerprint is only compared when one is supplied, which keeps
 * node-locked and floating licences usable with the same format.
 */
export function verifyLicense(
  text: string,
  publicKeyPem: string,
  options: { fingerprint?: string | null; now?: number } = {}
): LicenseVerification {
  const parts = splitLicense(text);
  if (!parts) {
    return reject("malformed");
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return reject("malformed");
  }
  if (!isPayload(decoded)) {
    return reject("malformed");
  }
  if (decoded.v !== LICENSE_VERSION) {
    return reject("unsupported_version");
  }

  const payload = normalizePayload(decoded);
  const signed = Buffer.from(`${parts[0]}.${parts[1]}`, "ascii");
  let signatureValid = false;
  try {
    signatureValid = verify(null, signed, publicKeyPem, Buffer.from(parts[2], "base64url"));
  } catch {
    signatureValid = false;
  }
  if (!signatureValid) {
    return reject("bad_signature");
  }

  const now = options.now ?? Math.floor(Date.now() / 1000);
  if (payload.exp <= now) {
    return reject("expired", payload);
  }

  const fingerprint = options.fingerprint ?? null;
  if (
    payload.fp !== null &&
    fingerprint !== null &&
    normalizeFingerprint(payload.fp) !== normalizeFingerprint(fingerprint)
  ) {
    return reject("fingerprint_mismatch", payload);
  }

  return { valid: true, reason: null, payload };
}
