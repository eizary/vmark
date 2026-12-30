import { createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";

export const PROTOCOL_LABEL = "vmark/v1";

/** Payload layout constants. One payload is 176 bits: 16 chunks of 11 bits. */
export const PAYLOAD_VERSION = 1;
export const BODY_BYTES = 16;
export const TAG_BYTES = 6;
export const PAYLOAD_BYTES = BODY_BYTES + TAG_BYTES;
export const CHUNK_BITS = 11;
export const CHUNK_COUNT = (PAYLOAD_BYTES * 8) / CHUNK_BITS;
export const KEY_BYTES = 20;
export const MAX_CHUNK_VALUE = (1 << CHUNK_BITS) - 1;

export function hmacSha256(secret: Buffer, ...parts: Buffer[]): Buffer {
  const hmac = createHmac("sha256", secret);
  for (const part of parts) {
    hmac.update(part);
  }
  return hmac.digest();
}

/** Key material used to hide the payload; derived from the tenant key. */
export function deriveEncodingKey(keyBytes: Buffer): Buffer {
  return hmacSha256(keyBytes, Buffer.from(`${PROTOCOL_LABEL}/encode`));
}

/** Deterministic keystream that masks the payload bytes. */
export function deriveKeystream(encodingKey: Buffer): Buffer {
  return hmacSha256(encodingKey, Buffer.from(`${PROTOCOL_LABEL}/keystream`));
}

export function computeTag(encodingKey: Buffer, body: Buffer): Buffer {
  return hmacSha256(encodingKey, Buffer.from(`${PROTOCOL_LABEL}/tag`), body).subarray(0, TAG_BYTES);
}

export function xorBytes(left: Buffer, right: Buffer): Buffer {
  const length = Math.min(left.length, right.length);
  const out = Buffer.alloc(length);
  for (let i = 0; i < length; i++) {
    out[i] = left[i] ^ right[i];
  }
  return out;
}

export function equalBytes(left: Buffer, right: Buffer): boolean {
  if (left.length !== right.length) {
    return false;
  }
  return timingSafeEqual(left, right);
}

export function randomKeyBytes(): Buffer {
  return randomBytes(KEY_BYTES);
}

export function sha256Hex(input: Buffer | string): string {
  return createHash("sha256").update(input).digest("hex");
}
