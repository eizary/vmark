import { Injectable } from "@nestjs/common";
import { formatKey, tryParseKey } from "@vmark/core";

import { DbService } from "../db";
import { optionalString, requireString } from "../common/validate";
import { signJwt, verifyJwt } from "../common/crypto";
import { config } from "../config";
import { KeysService } from "../keys/keys.service";

@Injectable()
export class AttestService {
  constructor(
    private readonly db: DbService,
    private readonly keys: KeysService
  ) {}

  private log(tenantId: string | null, keyVersionId: string | null, fingerprint: string | null, result: string, ip: string) {
    this.db.run(
      "INSERT INTO attest_logs (tenant_id, key_version_id, fingerprint, result, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      tenantId,
      keyVersionId,
      fingerprint,
      result,
      ip,
      new Date().toISOString()
    );
  }

  /** Called by a shipped application at start-up to prove it holds a key. */
  attest(body: Record<string, unknown>, ip: string) {
    const keyText = requireString(body.key, "key", 200);
    const fingerprint = optionalString(body.fingerprint, "fingerprint", 200);
    const parsed = tryParseKey(keyText);

    if (!parsed) {
      this.log(null, null, fingerprint, "malformed-key", ip);
      return { valid: false, reason: "malformed-key" };
    }

    const canonical = formatKey(parsed);
    const row = this.keys.findByPlaintext(canonical);
    if (!row) {
      this.log(null, null, fingerprint, "unknown-key", ip);
      return { valid: false, reason: "unknown-key" };
    }

    this.log(row.tenant_id, row.id, fingerprint, "valid", ip);

    const issuedAt = new Date();
    return {
      valid: true,
      token: signJwt(
        {
          typ: "attest",
          tid: row.tenant_id,
          kv: row.id,
          fp: fingerprint,
        },
        config.attestTokenTtl
      ),
      expiresAt: new Date(issuedAt.getTime() + config.attestTokenTtl * 1000).toISOString(),
      tenantId: row.tenant_id,
      keyLabel: row.label,
      keyHint: row.key_hint,
    };
  }

  /** Validates a token that was handed to a shipped application. */
  verifyToken(body: Record<string, unknown>) {
    const token = requireString(body.token, "token", 8192);
    const claims = verifyJwt<{ typ: string; tid: string; kv: string; fp?: string | null; exp: number }>(token);
    if (!claims || claims.typ !== "attest") {
      return { valid: false, reason: "invalid-token" };
    }
    const key = this.db.get<{ status: string }>("SELECT status FROM key_versions WHERE id = ?", claims.kv);
    if (!key) {
      return { valid: false, reason: "key-removed" };
    }
    return {
      valid: true,
      tenantId: claims.tid,
      keyVersionId: claims.kv,
      keyStatus: key.status,
      fingerprint: claims.fp ?? null,
      expiresAt: new Date(claims.exp * 1000).toISOString(),
    };
  }
}
