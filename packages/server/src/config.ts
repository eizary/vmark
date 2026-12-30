import * as path from "path";

function resolveDbPath(): string {
  const configured = process.env.VW_DB_PATH;
  if (configured) {
    return path.isAbsolute(configured) ? configured : path.resolve(process.cwd(), configured);
  }
  return path.resolve(process.cwd(), "data", "vmark.db");
}

const jwtSecret = process.env.VW_JWT_SECRET ?? "";
const keySecret = process.env.VW_KEY_ENCRYPTION_SECRET ?? "";
const activationTtl = Number(process.env.VW_ACTIVATION_TTL ?? 900);
const statusListTtl = Number(process.env.VW_STATUS_LIST_TTL ?? 7 * 24 * 60 * 60);
const passwordResetTtl = Number(process.env.VW_PASSWORD_RESET_TTL ?? 3600);
const auditRetention = Number(process.env.VW_AUDIT_RETENTION_DAYS ?? 180);

const isProduction = process.env.NODE_ENV === "production";
const corsOrigins = (process.env.VW_CORS_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter((origin) => origin.length > 0);

export const config = {
  port: Number(process.env.VW_PORT ?? 4000),
  jwtSecret: jwtSecret || "vmark-dev-jwt-secret-do-not-use-in-production",
  keyEncryptionSecret: keySecret || "vmark-dev-key-secret-do-not-use-in-production",
  dbPath: resolveDbPath(),
  accessTokenTtl: 60 * 60 * 12,
  refreshTokenTtl: 60 * 60 * 24 * 30,
  attestTokenTtl: 60 * 60 * 24,
  /** How long an activation seat lease stays alive without a heartbeat. */
  activationTtlSeconds: Number.isFinite(activationTtl) && activationTtl > 0 ? Math.floor(activationTtl) : 900,
  /** How long a signed revocation snapshot stays acceptable to offline verifiers. */
  statusListTtlSeconds:
    Number.isFinite(statusListTtl) && statusListTtl > 0 ? Math.floor(statusListTtl) : 7 * 24 * 60 * 60,
  /** Lifetime of an admin issued password reset link. */
  passwordResetTtlSeconds:
    Number.isFinite(passwordResetTtl) && passwordResetTtl > 0 ? Math.floor(passwordResetTtl) : 3600,
  /** Days an audit entry is kept. Zero disables automatic purging. */
  auditRetentionDays: Number.isFinite(auditRetention) && auditRetention >= 0 ? Math.floor(auditRetention) : 180,
  isProduction,
  /** Production always requires real secrets; development can opt in. */
  requireSecrets: isProduction || process.env.VW_REQUIRE_SECRETS === "true",
  /** Behind a reverse proxy, trust X-Forwarded-* headers for client addresses. */
  trustProxy: process.env.VW_TRUST_PROXY === "true",
  /** Allowed browser origins for the API. Empty keeps the API same-origin only. */
  corsOrigins,
  usingDevSecrets: jwtSecret.length === 0 || keySecret.length === 0,
  weakSecrets:
    (jwtSecret.length > 0 && jwtSecret.length < 32) || (keySecret.length > 0 && keySecret.length < 32),
};
