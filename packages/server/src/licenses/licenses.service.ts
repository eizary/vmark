import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import {
  compareVersions,
  formatLicense,
  formatStatusList,
  generateLicenseKeyPair,
  isValidVersion,
  licenseKeyId,
  parseLicense,
  verifyLicense,
  type LicenseVerification,
} from "@vmark/core";

import { DbService } from "../db";
import { config } from "../config";
import { openSecret, randomId, randomToken, sealSecret, sha256Hex } from "../common/crypto";
import { optionalString } from "../common/validate";
import { ProjectsService } from "../projects/projects.service";

interface SigningKeyRow {
  kid: string;
  sealed_private: string;
  public_pem: string;
  created_at: string;
  retired_at: string | null;
}

interface LicenseRow {
  id: string;
  tenant_id: string;
  project_id: string | null;
  lid: string;
  status: string;
  features: string;
  seats: number;
  issued_at: string;
  expires_at: string;
  revoked_at: string | null;
  fingerprint: string | null;
  license_text: string;
  created_by: string | null;
  project_name?: string | null;
}

export interface LicenseRecord {
  id: string;
  lid: string;
  status: string;
  projectId: string | null;
  projectName: string | null;
  features: string[];
  seats: number;
  seatsUsed: number;
  issuedAt: string;
  expiresAt: string;
  revokedAt: string | null;
  fingerprint: string | null;
  appVersion: string | null;
  kid: string;
  license: string;
  createdBy: string | null;
}

export interface SigningKeyInfo {
  kid: string;
  publicKey: string;
  createdAt: string;
  retiredAt: string | null;
  active: boolean;
}

export interface LicenseQuery {
  limit?: number;
  offset?: number;
  status?: string | null;
  projectId?: string | null;
}

export interface LicensePage {
  items: LicenseRecord[];
  total: number;
  limit: number;
  offset: number;
}

const MAX_SEATS = 100000;
const MAX_DAYS = 3650;
const MAX_FEATURES = 20;
const MAX_FEATURE_LENGTH = 40;

function publicRow(row: LicenseRow, seatsUsed: number): LicenseRecord {
  let features: string[] = [];
  try {
    const parsed: unknown = JSON.parse(row.features);
    features = Array.isArray(parsed) ? parsed.filter((entry): entry is string => typeof entry === "string") : [];
  } catch {
    features = [];
  }
  return {
    id: row.id,
    lid: row.lid,
    status: row.status,
    projectId: row.project_id,
    projectName: row.project_name ?? null,
    features,
    seats: row.seats,
    seatsUsed,
    issuedAt: row.issued_at,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    fingerprint: row.fingerprint,
    appVersion: parseLicense(row.license_text)?.av ?? null,
    kid: parseLicense(row.license_text)?.kid ?? "",
    license: row.license_text,
    createdBy: row.created_by,
  };
}

@Injectable()
export class LicensesService {
  constructor(
    private readonly db: DbService,
    private readonly projects: ProjectsService
  ) {}

  /**
   * The key that signs new licences. Rotating retires the previous key but
   * keeps it available for verification.
   */
  private ensureSigningKey(): SigningKeyRow {
    const existing = this.db.get<SigningKeyRow>(
      "SELECT * FROM signing_keys WHERE retired_at IS NULL ORDER BY created_at DESC LIMIT 1"
    );
    if (existing) {
      return existing;
    }
    return this.createSigningKey();
  }

  private createSigningKey(): SigningKeyRow {
    const pair = generateLicenseKeyPair();
    const row: SigningKeyRow = {
      kid: pair.kid,
      sealed_private: sealSecret(pair.privateKeyPem),
      public_pem: pair.publicKeyPem,
      created_at: new Date().toISOString(),
      retired_at: null,
    };
    this.db.run(
      "INSERT INTO signing_keys (kid, sealed_private, public_pem, created_at, retired_at) VALUES (?, ?, ?, ?, ?)",
      row.kid,
      row.sealed_private,
      row.public_pem,
      row.created_at,
      null
    );
    return row;
  }

  private keyRows(): SigningKeyRow[] {
    return this.db.all<SigningKeyRow>("SELECT * FROM signing_keys ORDER BY created_at DESC, kid DESC");
  }

  publicKey(): SigningKeyInfo {
    const row = this.ensureSigningKey();
    return {
      kid: row.kid || licenseKeyId(row.public_pem),
      publicKey: row.public_pem,
      createdAt: row.created_at,
      retiredAt: row.retired_at,
      active: true,
    };
  }

  /** Every key ever used, retired ones included, so verifiers stay in sync. */
  publicKeys(): SigningKeyInfo[] {
    this.ensureSigningKey();
    return this.keyRows().map((row) => ({
      kid: row.kid || licenseKeyId(row.public_pem),
      publicKey: row.public_pem,
      createdAt: row.created_at,
      retiredAt: row.retired_at,
      active: row.retired_at === null,
    }));
  }

  /**
   * Verifies a licence against every signing key, so licences issued before
   * a rotation keep verifying after it.
   */
  verifyLicenseText(text: string): LicenseVerification {
    let signed: LicenseVerification | null = null;
    let last: LicenseVerification | null = null;
    for (const row of this.keyRows()) {
      const result = verifyLicense(text, row.public_pem);
      if (result.valid) {
        return result;
      }
      last = result;
      if (result.reason !== "bad_signature" && signed === null) {
        signed = result;
      }
    }
    return signed ?? last ?? { valid: false, reason: "bad_signature", payload: null };
  }

  /**
   * Retires the active key and starts signing with a fresh one. Retired keys
   * stay in the published key set so existing licences still verify.
   */
  rotateSigningKey(): { previousKid: string | null; key: SigningKeyInfo; keys: SigningKeyInfo[] } {
    return this.db.transaction(() => {
      const current = this.db.get<SigningKeyRow>(
        "SELECT * FROM signing_keys WHERE retired_at IS NULL ORDER BY created_at DESC LIMIT 1"
      );
      if (current) {
        this.db.run(
          "UPDATE signing_keys SET retired_at = ? WHERE kid = ?",
          new Date().toISOString(),
          current.kid
        );
      }
      const created = this.createSigningKey();
      return {
        previousKid: current ? current.kid || licenseKeyId(current.public_pem) : null,
        key: {
          kid: created.kid,
          publicKey: created.public_pem,
          createdAt: created.created_at,
          retiredAt: null,
          active: true,
        },
        keys: this.publicKeys(),
      };
    });
  }

  /**
   * Signed snapshot of every revoked licence in the workspace. Verifiers
   * consume it offline, so the text is short lived and re-signed on demand.
   */
  statusList(tenantId: string): {
    kid: string;
    text: string;
    seq: number;
    issuedAt: string;
    expiresAt: string;
    revoked: Array<{ lid: string; at: string; reason: string | null }>;
  } {
    const keyRow = this.ensureSigningKey();
    const kid = keyRow.kid || licenseKeyId(keyRow.public_pem);
    const rows = this.db.all<{ lid: string; revoked_at: string }>(
      "SELECT lid, revoked_at FROM licenses WHERE tenant_id = ? AND status = 'revoked' ORDER BY revoked_at ASC",
      tenantId
    );

    const iat = Math.floor(Date.now() / 1000);
    const exp = iat + config.statusListTtlSeconds;
    const revoked = rows.map((row) => ({
      lid: row.lid,
      at: Math.floor(new Date(row.revoked_at).getTime() / 1000),
      reason: "revoked" as string | null,
    }));

    const text = formatStatusList(
      { tid: tenantId, kid, seq: iat, iat, exp, revoked },
      openSecret(keyRow.sealed_private)
    );

    return {
      kid,
      text,
      seq: iat,
      issuedAt: new Date(iat * 1000).toISOString(),
      expiresAt: new Date(exp * 1000).toISOString(),
      revoked: revoked.map((entry) => ({
        lid: entry.lid,
        at: new Date(entry.at * 1000).toISOString(),
        reason: entry.reason,
      })),
    };
  }

  private listRow(tenantId: string, id: string): LicenseRow {
    const row = this.db.get<LicenseRow>(
      `SELECT l.*, p.name AS project_name FROM licenses l
       LEFT JOIN projects p ON p.id = l.project_id
       WHERE l.id = ? AND l.tenant_id = ?`,
      id,
      tenantId
    );
    if (!row) {
      throw new NotFoundException("License not found");
    }
    return row;
  }

  private activeSeats(licenseId: string): number {
    return (
      this.db.get<{ total: number }>(
        "SELECT COUNT(*) AS total FROM activations WHERE license_id = ? AND status = 'active' AND expires_at > ?",
        licenseId,
        new Date().toISOString()
      )?.total ?? 0
    );
  }

  list(tenantId: string, query: LicenseQuery = {}): LicensePage {
    const limit = query.limit ?? 20;
    const offset = query.offset ?? 0;
    const conditions = ["l.tenant_id = ?"];
    const params: unknown[] = [tenantId];
    if (query.status) {
      conditions.push("l.status = ?");
      params.push(query.status);
    }
    if (query.projectId) {
      conditions.push("l.project_id = ?");
      params.push(query.projectId);
    }
    const where = conditions.join(" AND ");

    const total =
      this.db.get<{ total: number }>(
        `SELECT COUNT(*) AS total FROM licenses l WHERE ${where}`,
        ...params
      )?.total ?? 0;
    const rows = this.db.all<LicenseRow>(
      `SELECT l.*, p.name AS project_name FROM licenses l
       LEFT JOIN projects p ON p.id = l.project_id
       WHERE ${where} ORDER BY l.issued_at DESC, l.lid DESC LIMIT ? OFFSET ?`,
      ...params,
      limit,
      offset
    );
    return { items: rows.map((row) => publicRow(row, this.activeSeats(row.id))), total, limit, offset };
  }

  get(tenantId: string, id: string): LicenseRecord {
    const row = this.listRow(tenantId, id);
    return publicRow(row, this.activeSeats(row.id));
  }

  private normalizeFeatures(value: unknown): string[] {
    if (value === undefined || value === null) {
      return [];
    }
    if (!Array.isArray(value)) {
      throw new BadRequestException("features must be an array");
    }
    if (value.length > MAX_FEATURES) {
      throw new BadRequestException(`features has more than ${MAX_FEATURES} entries`);
    }
    const features: string[] = [];
    for (const entry of value) {
      if (typeof entry !== "string") {
        throw new BadRequestException("features must contain strings");
      }
      const trimmed = entry.trim();
      if (trimmed.length === 0) {
        continue;
      }
      if (trimmed.length > MAX_FEATURE_LENGTH) {
        throw new BadRequestException(`A feature exceeds ${MAX_FEATURE_LENGTH} characters`);
      }
      features.push(trimmed);
    }
    return features;
  }

  private integerInRange(value: unknown, field: string, min: number, max: number, fallback: number): number {
    if (value === undefined || value === null || value === "") {
      return fallback;
    }
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
      throw new BadRequestException(`${field} must be an integer between ${min} and ${max}`);
    }
    return parsed;
  }

  /** Latest release of a project, when the project ships versioned updates. */
  private latestReleaseVersion(projectId: string): string | null {
    return (
      this.db.get<{ version: string }>(
        "SELECT version FROM releases WHERE project_id = ? ORDER BY serial DESC LIMIT 1",
        projectId
      )?.version ?? null
    );
  }

  issue(
    tenantId: string,
    body: Record<string, unknown>,
    actor: string
  ): { record: LicenseRecord; license: string } {
    const features = this.normalizeFeatures(body.features);
    const seats = this.integerInRange(body.seats, "seats", 1, MAX_SEATS, 1);
    const days = this.integerInRange(body.days, "days", 1, MAX_DAYS, 365);
    const fingerprint = optionalString(body.fingerprint, "fingerprint", 128);

    let projectId: string | null = optionalString(body.projectId, "projectId", 64);
    if (projectId) {
      projectId = this.projects.require(tenantId, projectId).id;
    }

    let appVersion = optionalString(body.appVersion, "appVersion", 40);
    if (appVersion !== null) {
      appVersion = appVersion.trim();
      if (!isValidVersion(appVersion)) {
        throw new BadRequestException("appVersion must look like 1.2.3");
      }
    }
    if (!appVersion && projectId) {
      appVersion = this.latestReleaseVersion(projectId);
    }

    const keyRow = this.ensureSigningKey();
    const iat = Math.floor(Date.now() / 1000);
    const exp = iat + days * 24 * 60 * 60;
    const lid = `LIC-${sha256Hex(`${randomToken(9)}${randomId()}`).slice(0, 12).toUpperCase()}`;

    const license = formatLicense(
      {
        lid,
        tid: tenantId,
        pid: projectId,
        features,
        seats,
        iat,
        exp,
        fp: fingerprint,
        kid: keyRow.kid,
        av: appVersion,
      },
      openSecret(keyRow.sealed_private)
    );

    const id = randomId();
    this.db.run(
      `INSERT INTO licenses
        (id, tenant_id, project_id, lid, status, features, seats, issued_at, expires_at, revoked_at, fingerprint, license_text, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      tenantId,
      projectId,
      lid,
      "active",
      JSON.stringify(features),
      seats,
      new Date(iat * 1000).toISOString(),
      new Date(exp * 1000).toISOString(),
      null,
      fingerprint,
      license,
      actor
    );

    return { record: this.get(tenantId, id), license };
  }

  revoke(tenantId: string, id: string): void {
    const row = this.listRow(tenantId, id);
    if (row.status === "revoked") {
      return;
    }
    const now = new Date().toISOString();
    this.db.transaction(() => {
      this.db.run("UPDATE licenses SET status = 'revoked', revoked_at = ? WHERE id = ?", now, id);
      this.db.run(
        "UPDATE activations SET status = 'released', released_at = ?, release_reason = 'revoked' WHERE license_id = ? AND status = 'active'",
        now,
        id
      );
    });
  }

  /**
   * Revokes active licences issued for an older application version and
   * frees the seats their clients hold, so updated clients can take over.
   */
  autoRevokeBelowProject(
    tenantId: string,
    projectId: string,
    version: string
  ): Array<{ id: string; lid: string }> {
    const rows = this.db.all<{ id: string; lid: string; license_text: string }>(
      "SELECT id, lid, license_text FROM licenses WHERE tenant_id = ? AND project_id = ? AND status = 'active'",
      tenantId,
      projectId
    );
    const now = new Date().toISOString();
    const revoked: Array<{ id: string; lid: string }> = [];
    for (const row of rows) {
      const appVersion = parseLicense(row.license_text)?.av ?? null;
      if (appVersion !== null && compareVersions(appVersion, version) >= 0) {
        continue;
      }
      this.db.run("UPDATE licenses SET status = 'revoked', revoked_at = ? WHERE id = ?", now, row.id);
      this.db.run(
        "UPDATE activations SET status = 'released', released_at = ?, release_reason = 'superseded' WHERE license_id = ? AND status = 'active'",
        now,
        row.id
      );
      revoked.push({ id: row.id, lid: row.lid });
    }
    return revoked;
  }
}
