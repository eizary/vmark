import { KEY_BYTES, randomKeyBytes } from "./crypto";
import { decodeBase32, encodeBase32 } from "./base32";

const KEY_PREFIX = "VK";
const KEY_TEXT_LENGTH = 32;

export interface GeneratedKey {
  raw: Buffer;
  text: string;
}

export function generateKey(): GeneratedKey {
  const raw = randomKeyBytes();
  return { raw, text: formatKey(raw) };
}

export function formatKey(raw: Buffer): string {
  if (raw.length !== KEY_BYTES) {
    throw new Error(`Key material must be ${KEY_BYTES} bytes`);
  }
  const encoded = encodeBase32(raw);
  const groups = encoded.match(/.{1,4}/g) ?? [];
  return `${KEY_PREFIX}-${groups.join("-")}`;
}

export function normalizeKeyText(text: string): string {
  return text
    .trim()
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "")
    .replace(/^VK/, "");
}

export function parseKey(text: string): Buffer {
  const normalized = normalizeKeyText(text);
  if (normalized.length !== KEY_TEXT_LENGTH) {
    throw new Error("Verification key must contain 32 characters");
  }
  const raw = decodeBase32(normalized);
  if (raw.length !== KEY_BYTES) {
    throw new Error("Verification key has an invalid length");
  }
  return raw;
}

export function tryParseKey(text: string): Buffer | null {
  try {
    return parseKey(text);
  } catch {
    return null;
  }
}

export function isKeyText(text: string): boolean {
  return tryParseKey(text) !== null;
}

/** Shows enough of the key to identify it in a list, without exposing it. */
export function maskKey(text: string): string {
  const normalized = normalizeKeyText(text);
  if (normalized.length < 12) {
    return "****";
  }
  return `VK-${normalized.slice(0, 4)}-****-****-****-${normalized.slice(-4)}`;
}
