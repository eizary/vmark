import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DatabaseSync } = require("node:sqlite") as { DatabaseSync: any };

const dbPath = path.join(os.tmpdir(), `vmark-migration-${process.pid}-${Date.now()}.db`);
process.env.VW_DB_PATH = dbPath;

function columns(raw: any, table: string): string[] {
  return raw.prepare(`PRAGMA table_info(${table})`).all().map((row: { name: string }) => row.name);
}

let db: { close: () => void; raw: any } | null = null;

before(() => {
  for (const suffix of ["", "-wal", "-shm"]) {
    fs.rmSync(`${dbPath}${suffix}`, { force: true });
  }

  const legacy = new DatabaseSync(dbPath);
  legacy.exec(`
    CREATE TABLE activations (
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
      ip TEXT
    );
    CREATE TABLE releases (
      serial INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT NOT NULL UNIQUE,
      tenant_id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      version TEXT NOT NULL,
      revoke_older INTEGER NOT NULL,
      revoked_count INTEGER NOT NULL,
      created_by TEXT,
      created_at TEXT NOT NULL
    );
  `);
  legacy.close();
});

after(() => {
  db?.close();
  for (const suffix of ["", "-wal", "-shm"]) {
    fs.rmSync(`${dbPath}${suffix}`, { force: true });
  }
});

describe("database migrations", () => {
  it("adds columns introduced after the first deployment", async () => {
    const { DbService } = await import("../db");
    db = new DbService();

    assert.ok(columns(db.raw, "activations").includes("app_version"));
    const releaseColumns = columns(db.raw, "releases");
    assert.ok(releaseColumns.includes("min_version"));
    assert.ok(releaseColumns.includes("notes"));
    assert.ok(releaseColumns.includes("download_url"));
  });

  it("keeps the migration idempotent", async () => {
    const { DbService } = await import("../db");
    const second = new DbService();
    try {
      assert.ok(columns(second.raw, "activations").includes("app_version"));
    } finally {
      second.close();
    }
  });
});
