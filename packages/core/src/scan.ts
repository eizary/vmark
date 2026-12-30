import { CHUNK_COUNT } from "./crypto";
import { WatermarkPayload, decodeValues } from "./codec";
import { tryParseKey } from "./keys";

export interface ValueGroup {
  values: number[];
  position: number;
}

export interface ScanHit {
  payload: WatermarkPayload;
  values: number[];
  keyIndex: number;
  position: number;
}

export interface ScanResult {
  candidates: number;
  hits: ScanHit[];
}

const MAX_GROUP_LENGTH = 600;
const MAX_VALUE = 100000;

/**
 * Collects every comma separated integer list in the text that has exactly
 * one payload worth of entries. The syntax around the list is irrelevant,
 * which is what makes the same scanner work for every supported language.
 */
export function extractValueGroups(text: string): ValueGroup[] {
  const groups: ValueGroup[] = [];
  const opener = /[[({]/g;
  let match: RegExpExecArray | null;

  while ((match = opener.exec(text)) !== null) {
    const start = match.index;
    const open = text[start];
    const close = open === "[" ? "]" : open === "(" ? ")" : "}";
    const limit = Math.min(text.length, start + MAX_GROUP_LENGTH);
    let end = -1;

    for (let index = start + 1; index < limit; index++) {
      const char = text[index];
      if (char === close) {
        end = index;
        break;
      }
      if ("[](){}".includes(char)) {
        break;
      }
    }
    if (end < 0) {
      continue;
    }

    const inner = text.slice(start + 1, end);
    if (!/^[\s0-9,;]*$/.test(inner)) {
      continue;
    }

    const values = inner
      .split(/[,;]/)
      .map((token) => token.trim())
      .filter((token) => token.length > 0)
      .map((token) => Number(token));

    if (values.length !== CHUNK_COUNT) {
      continue;
    }
    if (values.some((value) => !Number.isInteger(value) || value < 0 || value > MAX_VALUE)) {
      continue;
    }

    groups.push({ values, position: start });
  }

  return groups;
}

/**
 * Finds carriers in a text blob. Only a key that was used to issue the
 * carrier can turn a candidate back into a readable payload.
 */
export function scanText(text: string, keys: Array<string | Buffer>): ScanResult {
  const keyBytes = keys
    .map((key) => (typeof key === "string" ? tryParseKey(key) : key))
    .filter((key): key is Buffer => key !== null && key !== undefined);

  if (keyBytes.length === 0) {
    return { candidates: extractValueGroups(text).length, hits: [] };
  }

  const groups = extractValueGroups(text);
  const hits: ScanHit[] = [];

  for (const group of groups) {
    for (let keyIndex = 0; keyIndex < keyBytes.length; keyIndex++) {
      const payload = decodeValues(group.values, keyBytes[keyIndex]);
      if (payload) {
        hits.push({
          payload,
          values: group.values,
          keyIndex,
          position: group.position,
        });
        break;
      }
    }
  }

  return { candidates: groups.length, hits };
}
