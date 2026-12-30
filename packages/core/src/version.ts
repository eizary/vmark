/**
 * Compares two dotted numeric versions such as "1.10.0" and "1.9.3".
 * Missing segments count as zero, so "2" and "2.0.0" are equal.
 * Returns -1 when a is older, 1 when a is newer and 0 when they match.
 */
export function compareVersions(a: string, b: string): number {
  const left = a.trim().split(".");
  const right = b.trim().split(".");
  const length = Math.max(left.length, right.length);

  for (let index = 0; index < length; index++) {
    const leftValue = toSegment(left[index]);
    const rightValue = toSegment(right[index]);
    if (leftValue !== rightValue) {
      return leftValue < rightValue ? -1 : 1;
    }
  }
  return 0;
}

function toSegment(value: string | undefined): number {
  if (value === undefined) {
    return 0;
  }
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** True when the value is a dotted numeric version such as "1.2.3". */
export function isValidVersion(value: string): boolean {
  return /^\d+(\.\d+){0,3}$/.test(value.trim());
}
