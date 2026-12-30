import { Injectable, OnModuleDestroy } from "@nestjs/common";
import * as fs from "fs";
import * as path from "path";

import { config } from "./config";

// node:sqlite is shipped with Node but the type definitions may lag behind,
// so it is loaded dynamically and kept loosely typed.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DatabaseSync } = require("node:sqlite") as { DatabaseSync: any };

const SCHEMA = `
CREATE TABLE IF NOT EXISTS tenants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL,
  token_version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS password_resets (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_by TEXT,
  created_at TEXT NOT NULL,
  used_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id);
CREATE INDEX IF NOT EXISTS idx_password_resets_tenant ON password_resets(tenant_id);

CREATE TABLE IF NOT EXISTS key_versions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  label TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  key_sealed TEXT NOT NULL,
  key_hint TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  retired_at TEXT
);

CREATE TABLE IF NOT EXISTS projects (
  serial INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  language TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL,
  archived_at TEXT
);

CREATE TABLE IF NOT EXISTS snippets (
  serial INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  key_version_id TEXT NOT NULL,
  language TEXT NOT NULL,
  variant INTEGER NOT NULL,
  file_name TEXT NOT NULL,
  class_name TEXT NOT NULL,
  code TEXT NOT NULL,
  note TEXT,
  status TEXT NOT NULL,
  issued_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE TABLE IF NOT EXISTS verifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id TEXT NOT NULL,
  source TEXT NOT NULL,
  filename TEXT,
  candidates INTEGER NOT NULL,
  matched INTEGER NOT NULL,
  detail TEXT,
  ip TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS attest_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id TEXT,
  key_version_id TEXT,
  fingerprint TEXT,
  result TEXT NOT NULL,
  ip TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  label TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  hint TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_used_at TEXT,
  revoked_at TEXT
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id TEXT NOT NULL,
  actor TEXT,
  action TEXT NOT NULL,
  target TEXT,
  ip TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS invitations (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL,
  invited_by TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  accepted_at TEXT
);

CREATE TABLE IF NOT EXISTS tenant_quotas (
  tenant_id TEXT PRIMARY KEY,
  max_members INTEGER NOT NULL,
  max_projects INTEGER NOT NULL,
  max_snippets INTEGER NOT NULL,
  max_verifications_month INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS signing_keys (
  kid TEXT PRIMARY KEY,
  sealed_private TEXT NOT NULL,
  public_pem TEXT NOT NULL,
  created_at TEXT NOT NULL,
  retired_at TEXT
);

CREATE TABLE IF NOT EXISTS licenses (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  project_id TEXT,
  lid TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL,
  features TEXT NOT NULL,
  seats INTEGER NOT NULL,
  issued_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  fingerprint TEXT,
  license_text TEXT NOT NULL,
  created_by TEXT
);

CREATE TABLE IF NOT EXISTS activations (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  license_id TEXT NOT NULL,
  lid TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL,
  first_seen_at TEXT NOT NULL,
  last_heartbeat_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  released_at TEXT,
  release_reason TEXT,
  app_version TEXT,
  ip TEXT,
  UNIQUE(license_id, fingerprint)
);

CREATE TABLE IF NOT EXISTS releases (
  serial INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  tenant_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  version TEXT NOT NULL,
  min_version TEXT,
  notes TEXT,
  download_url TEXT,
  revoke_older INTEGER NOT NULL,
  revoked_count INTEGER NOT NULL,
  created_by TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_snippets_project ON snippets(project_id);
CREATE INDEX IF NOT EXISTS idx_snippets_tenant ON snippets(tenant_id);
CREATE INDEX IF NOT EXISTS idx_keys_tenant ON key_versions(tenant_id);
CREATE INDEX IF NOT EXISTS idx_verifications_tenant ON verifications(tenant_id);
CREATE INDEX IF NOT EXISTS idx_audit_tenant ON audit_logs(tenant_id);
CREATE INDEX IF NOT EXISTS idx_invitations_tenant ON invitations(tenant_id);
CREATE INDEX IF NOT EXISTS idx_invitations_token ON invitations(token_hash);
CREATE INDEX IF NOT EXISTS idx_licenses_tenant ON licenses(tenant_id);
CREATE INDEX IF NOT EXISTS idx_activations_license ON activations(license_id);
CREATE INDEX IF NOT EXISTS idx_activations_tenant ON activations(tenant_id);
CREATE INDEX IF NOT EXISTS idx_releases_project ON releases(project_id);
CREATE INDEX IF NOT EXISTS idx_releases_tenant ON releases(tenant_id);
`;

@Injectable()
export class DbService implements OnModuleDestroy {
  readonly raw: any;

  constructor() {
    fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
    this.raw = new DatabaseSync(config.dbPath);
    this.raw.exec("PRAGMA journal_mode = WAL");
    this.raw.exec("PRAGMA foreign_keys = ON");
    this.raw.exec(SCHEMA);
    this.migrate();
  }

  /**
   * CREATE TABLE IF NOT EXISTS leaves existing deployments untouched, so
   * columns added after the first release are applied explicitly here.
   */
  private migrate(): void {
    this.ensureColumn("activations", "app_version", "TEXT");
    this.ensureColumn("releases", "min_version", "TEXT");
    this.ensureColumn("releases", "notes", "TEXT");
    this.ensureColumn("releases", "download_url", "TEXT");
    this.ensureColumn("users", "token_version", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("signing_keys", "retired_at", "TEXT");
  }

  private ensureColumn(table: string, column: string, definition: string): void {
    const columns = this.all<{ name: string }>(`PRAGMA table_info(${table})`);
    if (columns.some((entry) => entry.name === column)) {
      return;
    }
    this.raw.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }

  /** Runs work as one write transaction and rolls back if it throws. */
  transaction<T>(work: () => T): T {
    this.raw.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      this.raw.exec("COMMIT");
      return result;
    } catch (error) {
      try {
        this.raw.exec("ROLLBACK");
      } catch {
        // transaction already rolled back
      }
      throw error;
    }
  }

  all<T = any>(sql: string, ...params: any[]): T[] {
    return this.raw.prepare(sql).all(...params) as T[];
  }

  get<T = any>(sql: string, ...params: any[]): T | undefined {
    const row = this.raw.prepare(sql).get(...params);
    return row === undefined || row === null ? undefined : (row as T);
  }

  run(sql: string, ...params: any[]): { changes: number; lastInsertRowid: number } {
    const info = this.raw.prepare(sql).run(...params);
    return {
      changes: Number(info.changes ?? 0),
      lastInsertRowid: Number(info.lastInsertRowid ?? 0),
    };
  }

  close(): void {
    try {
      this.raw.close();
    } catch {
      // already closed
    }
  }

  onModuleDestroy(): void {
    this.close();
  }
}
