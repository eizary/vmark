import { BadRequestException } from "@nestjs/common";

export function requireString(value: unknown, field: string, maxLength = 512): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new BadRequestException(`${field} is required`);
  }
  if (value.length > maxLength) {
    throw new BadRequestException(`${field} is too long`);
  }
  return value.trim();
}

export function optionalString(value: unknown, field: string, maxLength = 20000): string | null {
  if (value === undefined || value === null || value === "") {
    return null;
  }
  if (typeof value !== "string") {
    throw new BadRequestException(`${field} must be a string`);
  }
  if (value.length > maxLength) {
    throw new BadRequestException(`${field} is too long`);
  }
  return value;
}

export function requireEmail(value: unknown): string {
  const email = requireString(value, "email", 320).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new BadRequestException("email is not a valid address");
  }
  return email;
}

export function requirePassword(value: unknown): string {
  if (typeof value !== "string" || value.length < 8) {
    throw new BadRequestException("password must be at least 8 characters");
  }
  if (value.length > 200) {
    throw new BadRequestException("password is too long");
  }
  return value;
}

export function requireArray(value: unknown, field: string, maxItems = 50): unknown[] {
  if (!Array.isArray(value)) {
    throw new BadRequestException(`${field} must be an array`);
  }
  if (value.length > maxItems) {
    throw new BadRequestException(`${field} has too many entries`);
  }
  return value;
}

export function requireOneOf<T extends string>(value: unknown, field: string, allowed: readonly T[]): T {
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    throw new BadRequestException(`${field} must be one of: ${allowed.join(", ")}`);
  }
  return value as T;
}

export function parseLimit(value: unknown, fallback = 50, max = 200): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }
  return Math.min(Math.floor(parsed), max);
}

/** Page offsets are never negative and never fractional. */
export function parseOffset(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return 0;
  }
  return Math.floor(parsed);
}
