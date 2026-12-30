import { sign, verify } from "crypto";

/** Textual envelope of a signed revocation status list: prefix.payload.signature. */
export const STATUS_LIST_PREFIX = "VM-LSL-1";
export const STATUS_LIST_VERSION = 1;

export interface StatusListEntry {
  /** Licence id that was revoked. */
  lid: string;
  /** Revoked at, unix seconds. */
  at: number;
  reason: string | null;
}

export interface StatusListPayload {
  v: number;
  /** Workspace the list belongs to. */
  tid: string;
  /** Signing key id, matching the licence signer. */
  kid: string;
  /** Generation counter, unix seconds at signing time. */
  seq: number;
  /** Issued at, unix seconds. */
  iat: number;
  /** Stale after this moment, unix seconds. */
  exp: number;
  rev: StatusListEntry[];
}

export interface StatusListInput {
  tid: string;
  kid: string;
  seq?: number;
  iat?: number;
  exp: number;
  revoked: Array<{ lid: string; at: number; reason?: string | null }>;
}

export type StatusListFailureReason = "malformed" | "unsupported_version" | "bad_signature" | "expired";

export interface StatusListVerification {
  valid: boolean;
  reason: StatusListFailureReason | null;
  payload: StatusListPayload | null;
}

/** Signs a revocation snapshot so verifiers can consume it offline. */
export function formatStatusList(input: StatusListInput, privateKeyPem: string): string {
  const iat = input.iat ?? Math.floor(Date.now() / 1000);
  const payload: StatusListPayload = {
    v: STATUS_LIST_VERSION,
    tid: input.tid,
    kid: input.kid,
    seq: input.seq ?? iat,
    iat,
    exp: input.exp,
    rev: input.revoked.map((entry) => ({
      lid: entry.lid,
      at: entry.at,
      reason: entry.reason ?? null,
    })),
  };
  const body = `${STATUS_LIST_PREFIX}.${Buffer.from(JSON.stringify(payload), "utf8").toString("base64url")}`;
  const signature = sign(null, Buffer.from(body, "ascii"), privateKeyPem);
  return `${body}.${signature.toString("base64url")}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEntry(value: unknown): value is StatusListEntry {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.lid === "string" &&
    typeof value.at === "number" &&
    (value.reason === null || typeof value.reason === "string")
  );
}

function isPayload(value: unknown): value is StatusListPayload {
  if (!isRecord(value)) {
    return false;
  }
  if (
    typeof value.v !== "number" ||
    typeof value.tid !== "string" ||
    typeof value.kid !== "string" ||
    typeof value.seq !== "number" ||
    typeof value.iat !== "number" ||
    typeof value.exp !== "number"
  ) {
    return false;
  }
  return Array.isArray(value.rev) && value.rev.every(isEntry);
}

function splitStatusList(text: string): string[] | null {
  const parts = text.trim().split(".");
  if (parts.length !== 3 || parts[0] !== STATUS_LIST_PREFIX) {
    return null;
  }
  return parts;
}

/** Returns the payload of a status list without checking the signature. */
export function parseStatusList(text: string): StatusListPayload | null {
  const parts = splitStatusList(text);
  if (!parts) {
    return null;
  }
  try {
    const decoded: unknown = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    return isPayload(decoded) ? decoded : null;
  } catch {
    return null;
  }
}

function reject(reason: StatusListFailureReason, payload: StatusListPayload | null = null): StatusListVerification {
  return { valid: false, reason, payload };
}

/**
 * Verifies a revocation snapshot offline. A list that is past its `exp`
 * moment is reported as expired so verifiers can require a fresh download.
 */
export function verifyStatusList(
  text: string,
  publicKeyPem: string,
  options: { now?: number } = {}
): StatusListVerification {
  const parts = splitStatusList(text);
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
  if (decoded.v !== STATUS_LIST_VERSION) {
    return reject("unsupported_version");
  }

  const payload = decoded;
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

  return { valid: true, reason: null, payload };
}

/** Looks a licence id up in a verified status list. */
export function isLicenseRevoked(
  payload: StatusListPayload | null | undefined,
  lid: string
): StatusListEntry | null {
  if (!payload) {
    return null;
  }
  return payload.rev.find((entry) => entry.lid === lid) ?? null;
}
