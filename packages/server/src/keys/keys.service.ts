import { Injectable, NotFoundException } from "@nestjs/common";
import { generateKey, maskKey, parseKey } from "@vmark/core";

import { DbService } from "../db";
import { openSecret, randomId, sealSecret, sha256Hex } from "../common/crypto";

export interface KeyRow {
  id: string;
  tenant_id: string;
  label: string;
  key_hash: string;
  key_sealed: string;
  key_hint: string;
  status: string;
  created_at: string;
  retired_at: string | null;
}

export interface LoadedKey {
  id: string;
  label: string;
  raw: Buffer;
}

export interface PublicKey {
  id: string;
  label: string;
  hint: string;
  status: string;
  createdAt: string;
  retiredAt: string | null;
  snippetCount: number;
}

@Injectable()
export class KeysService {
  constructor(private readonly db: DbService) {}

  create(tenantId: string, label: string): { row: KeyRow; plaintext: string } {
    const generated = generateKey();
    const row: KeyRow = {
      id: randomId(),
      tenant_id: tenantId,
      label,
      key_hash: sha256Hex(generated.text),
      key_sealed: sealSecret(generated.text),
      key_hint: maskKey(generated.text),
      status: "active",
      created_at: new Date().toISOString(),
      retired_at: null,
    };
    this.db.run(
      `INSERT INTO key_versions (id, tenant_id, label, key_hash, key_sealed, key_hint, status, created_at, retired_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      row.id,
      row.tenant_id,
      row.label,
      row.key_hash,
      row.key_sealed,
      row.key_hint,
      row.status,
      row.created_at,
      row.retired_at
    );
    return { row, plaintext: generated.text };
  }

  /** Returns the newest usable key, creating one when the tenant has none. */
  ensureActive(tenantId: string): { row: KeyRow; plaintext: string | null; created: boolean } {
    const existing = this.db.get<KeyRow>(
      "SELECT * FROM key_versions WHERE tenant_id = ? AND status = 'active' ORDER BY created_at DESC LIMIT 1",
      tenantId
    );
    if (existing) {
      return { row: existing, plaintext: null, created: false };
    }
    const created = this.create(tenantId, "Primary key");
    return { row: created.row, plaintext: created.plaintext, created: true };
  }

  findByPlaintext(plaintext: string): KeyRow | undefined {
    return this.db.get<KeyRow>("SELECT * FROM key_versions WHERE key_hash = ?", sha256Hex(plaintext));
  }

  list(tenantId: string): PublicKey[] {
    const rows = this.db.all<KeyRow>(
      "SELECT * FROM key_versions WHERE tenant_id = ? ORDER BY created_at DESC",
      tenantId
    );
    return rows.map((row) => ({
      id: row.id,
      label: row.label,
      hint: row.key_hint,
      status: row.status,
      createdAt: row.created_at,
      retiredAt: row.retired_at,
      snippetCount:
        this.db.get<{ total: number }>("SELECT COUNT(*) AS total FROM snippets WHERE key_version_id = ?", row.id)
          ?.total ?? 0,
    }));
  }

  retire(tenantId: string, id: string): void {
    const row = this.db.get<KeyRow>("SELECT * FROM key_versions WHERE id = ? AND tenant_id = ?", id, tenantId);
    if (!row) {
      throw new NotFoundException("Key not found");
    }
    this.db.run(
      "UPDATE key_versions SET status = 'retired', retired_at = ? WHERE id = ?",
      new Date().toISOString(),
      id
    );
  }

  /**
   * Every key of the tenant, including retired ones, so previously issued
   * snippets remain readable after a rotation.
   */
  loadForTenant(tenantId: string): LoadedKey[] {
    const rows = this.db.all<KeyRow>(
      "SELECT * FROM key_versions WHERE tenant_id = ? AND status != 'revoked' ORDER BY created_at DESC",
      tenantId
    );
    const loaded: LoadedKey[] = [];
    for (const row of rows) {
      try {
        loaded.push({ id: row.id, label: row.label, raw: parseKey(openSecret(row.key_sealed)) });
      } catch {
        // A key that cannot be opened is skipped rather than breaking a scan.
      }
    }
    return loaded;
  }
}
