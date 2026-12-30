import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { compareVersions, parseLicense } from "@vmark/core";

import { DbService } from "../db";
import { randomId, randomToken, sha256Hex } from "../common/crypto";
import { optionalString, requireString } from "../common/validate";
import { AuditService } from "../common/audit.service";
import { config } from "../config";
import { LicensesService } from "../licenses/licenses.service";

interface LicenseRow {
  id: string;
  tenant_id: string;
  project_id: string | null;
  lid: string;
  status: string;
  seats: number;
  expires_at: string;
  fingerprint: string | null;
  license_text: string;
}

interface ActivationRow {
  id: string;
  tenant_id: string;
  license_id: string;
  lid: string;
  fingerprint: string;
  token_hash: string;
  status: string;
  first_seen_at: string;
  last_heartbeat_at: string;
  expires_at: string;
  released_at: string | null;
  release_reason: string | null;
  app_version: string | null;
  ip: string | null;
}

export interface ActivationRecord {
  id: string;
  fingerprint: string;
  status: string;
  firstSeenAt: string;
  lastHeartbeatAt: string;
  leaseExpiresAt: string;
  appVersion: string | null;
  ip: string | null;
  releasedAt: string | null;
  releaseReason: string | null;
}

export interface ActivationResult {
  tenantId: string;
  activationId: string;
  token: string;
  lid: string;
  fingerprint: string;
  status: string;
  seatsUsed: number;
  seatsLimit: number;
  expiresAt: string;
}

function normalizeFingerprint(value: string): string {
  return value.trim().toLowerCase().replace(/[^0-9a-z]/g, "");
}

function publicActivation(row: ActivationRow): ActivationRecord {
  return {
    id: row.id,
    fingerprint: row.fingerprint,
    status: row.status,
    firstSeenAt: row.first_seen_at,
    lastHeartbeatAt: row.last_heartbeat_at,
    leaseExpiresAt: row.expires_at,
    appVersion: row.app_version,
    ip: row.ip,
    releasedAt: row.released_at,
    releaseReason: row.release_reason,
  };
}

@Injectable()
export class ActivationsService {
  constructor(
    private readonly db: DbService,
    private readonly licenses: LicensesService,
    private readonly audit: AuditService
  ) {}

  /** Leases that ran out are marked so seat counts stay honest. */
  private expireStale(licenseId: string): void {
    this.db.run(
      "UPDATE activations SET status = 'expired' WHERE license_id = ? AND status = 'active' AND expires_at <= ?",
      licenseId,
      new Date().toISOString()
    );
  }

  private seatsUsed(licenseId: string): number {
    return (
      this.db.get<{ total: number }>(
        "SELECT COUNT(*) AS total FROM activations WHERE license_id = ? AND status = 'active' AND expires_at > ?",
        licenseId,
        new Date().toISOString()
      )?.total ?? 0
    );
  }

  private loadLicense(lid: string, tenantId: string): LicenseRow {
    const row = this.db.get<LicenseRow>(
      "SELECT * FROM licenses WHERE lid = ? AND tenant_id = ?",
      lid,
      tenantId
    );
    if (!row) {
      throw new NotFoundException("License is not registered on this server");
    }
    return row;
  }

  private assertLicenseUsable(license: LicenseRow): void {
    if (license.status === "revoked") {
      throw new ForbiddenException("License has been revoked");
    }
    if (new Date(license.expires_at).getTime() <= Date.now()) {
      throw new ForbiddenException("License has expired");
    }
  }

  private leaseExpiry(): string {
    return new Date(Date.now() + config.activationTtlSeconds * 1000).toISOString();
  }

  /** Latest publish of a project, when it ships versioned updates. */
  private latestRelease(projectId: string | null): { version: string; minVersion: string } | null {
    if (!projectId) {
      return null;
    }
    const row = this.db.get<{ version: string; min_version: string | null }>(
      "SELECT version, min_version FROM releases WHERE project_id = ? ORDER BY serial DESC LIMIT 1",
      projectId
    );
    if (!row) {
      return null;
    }
    return { version: row.version, minVersion: row.min_version ?? row.version };
  }

  /**
   * Rejects a client whose application version is below the minimum supported
   * version of the latest release. Licences without a project are never gated.
   */
  private assertVersion(
    license: LicenseRow,
    activationVersion: string | null,
    requestVersion: string | null
  ): void {
    const release = this.latestRelease(license.project_id);
    if (!release) {
      return;
    }
    const clientVersion = requestVersion ?? activationVersion ?? parseLicense(license.license_text)?.av ?? null;
    if (!clientVersion || compareVersions(clientVersion, release.minVersion) < 0) {
      throw new ForbiddenException(
        `Application version ${clientVersion ?? "unknown"} is below the minimum supported version ${release.minVersion} (latest release ${release.version}); update the application`
      );
    }
  }

  activate(body: Record<string, unknown>, ip: string): ActivationResult {
    const text = requireString(body.license, "license", 8000);
    const fingerprintInput = requireString(body.fingerprint, "fingerprint", 128);
    const appVersion = optionalString(body.appVersion, "appVersion", 40);

    const verification = this.licenses.verifyLicenseText(text);
    if (!verification.valid || !verification.payload) {
      if (verification.reason === "expired") {
        throw new ForbiddenException("License has expired");
      }
      throw new BadRequestException("License signature is not valid");
    }

    const payload = verification.payload;
    const fingerprint = normalizeFingerprint(fingerprintInput);
    if (fingerprint.length === 0) {
      throw new BadRequestException("fingerprint is required");
    }
    if (payload.fp && normalizeFingerprint(payload.fp) !== fingerprint) {
      throw new ForbiddenException("License is locked to another machine");
    }

    const license = this.loadLicense(payload.lid, payload.tid);
    this.assertLicenseUsable(license);
    try {
      this.assertVersion(license, null, appVersion);
    } catch (error) {
      this.audit.record(license.tenant_id, "client", "activation.rejected", `license:${license.lid}`, ip);
      throw error;
    }

    this.expireStale(license.id);
    const existing = this.db.get<ActivationRow>(
      "SELECT * FROM activations WHERE license_id = ? AND fingerprint = ?",
      license.id,
      fingerprint
    );
    const used = this.seatsUsed(license.id);
    const needsSeat = !existing || existing.status !== "active";
    if (needsSeat && used >= license.seats) {
      throw new ConflictException(`All ${license.seats} seats of this license are in use`);
    }

    const token = `vma_${randomToken(32)}`;
    const nowIso = new Date().toISOString();
    const expiresAt = this.leaseExpiry();
    const activationId = existing?.id ?? randomId();

    if (existing) {
      this.db.run(
        `UPDATE activations SET status = 'active', token_hash = ?, last_heartbeat_at = ?, expires_at = ?,
           released_at = NULL, release_reason = NULL, app_version = ?, ip = ? WHERE id = ?`,
        sha256Hex(token),
        nowIso,
        expiresAt,
        appVersion,
        ip,
        activationId
      );
    } else {
      this.db.run(
        `INSERT INTO activations
          (id, tenant_id, license_id, lid, fingerprint, token_hash, status, first_seen_at, last_heartbeat_at, expires_at, released_at, release_reason, app_version, ip)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        activationId,
        license.tenant_id,
        license.id,
        license.lid,
        fingerprint,
        sha256Hex(token),
        "active",
        nowIso,
        nowIso,
        expiresAt,
        null,
        null,
        appVersion,
        ip
      );
    }

    return {
      tenantId: license.tenant_id,
      activationId,
      token,
      lid: license.lid,
      fingerprint,
      status: "active",
      seatsUsed: this.seatsUsed(license.id),
      seatsLimit: license.seats,
      expiresAt,
    };
  }

  heartbeat(body: Record<string, unknown>, ip: string): Omit<ActivationResult, "token"> {
    const token = requireString(body.token, "token", 200);
    const appVersion = optionalString(body.appVersion, "appVersion", 40);
    const activation = this.db.get<ActivationRow>(
      "SELECT * FROM activations WHERE token_hash = ?",
      sha256Hex(token)
    );
    if (!activation) {
      throw new UnauthorizedException("Unknown activation token");
    }
    if (activation.status === "released") {
      throw new ForbiddenException("Activation was released");
    }

    const license = this.db.get<LicenseRow>("SELECT * FROM licenses WHERE id = ?", activation.license_id);
    if (!license) {
      throw new NotFoundException("License is not registered on this server");
    }
    this.assertLicenseUsable(license);
    try {
      this.assertVersion(license, activation.app_version, appVersion);
    } catch (error) {
      this.db.run(
        "UPDATE activations SET status = 'released', released_at = ?, release_reason = 'superseded' WHERE id = ? AND status <> 'released'",
        new Date().toISOString(),
        activation.id
      );
      this.audit.record(license.tenant_id, "client", "activation.rejected", `license:${license.lid}`, ip);
      throw error;
    }

    this.expireStale(license.id);
    const fresh = this.db.get<ActivationRow>("SELECT * FROM activations WHERE id = ?", activation.id);
    if (!fresh) {
      throw new UnauthorizedException("Unknown activation token");
    }
    if (fresh.status !== "active") {
      if (this.seatsUsed(license.id) >= license.seats) {
        throw new ConflictException(`All ${license.seats} seats of this license are in use`);
      }
      this.db.run("UPDATE activations SET status = 'active' WHERE id = ?", fresh.id);
    }

    const expiresAt = this.leaseExpiry();
    this.db.run(
      "UPDATE activations SET last_heartbeat_at = ?, expires_at = ?, ip = ?, app_version = COALESCE(?, app_version) WHERE id = ?",
      new Date().toISOString(),
      expiresAt,
      ip,
      appVersion,
      fresh.id
    );

    return {
      tenantId: license.tenant_id,
      activationId: fresh.id,
      lid: license.lid,
      fingerprint: fresh.fingerprint,
      status: "active",
      seatsUsed: this.seatsUsed(license.id),
      seatsLimit: license.seats,
      expiresAt,
    };
  }

  release(body: Record<string, unknown>): {
    tenantId: string;
    released: boolean;
    lid: string;
    seatsUsed: number;
    seatsLimit: number;
  } {
    const token = requireString(body.token, "token", 200);
    const activation = this.db.get<ActivationRow>(
      "SELECT * FROM activations WHERE token_hash = ?",
      sha256Hex(token)
    );
    if (!activation) {
      throw new UnauthorizedException("Unknown activation token");
    }
    const license = this.db.get<LicenseRow>("SELECT * FROM licenses WHERE id = ?", activation.license_id);
    if (!license) {
      throw new NotFoundException("License is not registered on this server");
    }

    if (activation.status !== "released") {
      this.db.run(
        "UPDATE activations SET status = 'released', released_at = ?, release_reason = 'client' WHERE id = ?",
        new Date().toISOString(),
        activation.id
      );
    }

    return {
      tenantId: license.tenant_id,
      released: true,
      lid: license.lid,
      seatsUsed: this.seatsUsed(license.id),
      seatsLimit: license.seats,
    };
  }

  listForLicense(tenantId: string, licenseId: string): {
    items: ActivationRecord[];
    seatsUsed: number;
    seatsLimit: number;
  } {
    const license = this.licenses.get(tenantId, licenseId);
    this.expireStale(license.id);
    const rows = this.db.all<ActivationRow>(
      "SELECT * FROM activations WHERE license_id = ? ORDER BY first_seen_at DESC",
      license.id
    );
    return {
      items: rows.map(publicActivation),
      seatsUsed: this.seatsUsed(license.id),
      seatsLimit: license.seats,
    };
  }

  forceRelease(tenantId: string, id: string): { tenantId: string; lid: string; released: boolean } {
    const activation = this.db.get<ActivationRow>(
      "SELECT * FROM activations WHERE id = ? AND tenant_id = ?",
      id,
      tenantId
    );
    if (!activation) {
      throw new NotFoundException("Activation not found");
    }
    if (activation.status !== "released") {
      this.db.run(
        "UPDATE activations SET status = 'released', released_at = ?, release_reason = 'admin' WHERE id = ?",
        new Date().toISOString(),
        activation.id
      );
    }
    return { tenantId, lid: activation.lid, released: true };
  }
}
