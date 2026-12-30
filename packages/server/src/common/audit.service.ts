import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";

import { DbService } from "../db";
import { config } from "../config";

export interface AuditEntry {
  id: number;
  tenant_id: string;
  actor: string | null;
  action: string;
  target: string | null;
  ip: string | null;
  created_at: string;
}

export interface AuditQuery {
  limit?: number;
  offset?: number;
  action?: string | null;
}

export interface AuditPage {
  items: AuditEntry[];
  total: number;
  limit: number;
  offset: number;
  retentionDays: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const CLEANUP_INTERVAL_MS = DAY_MS;

@Injectable()
export class AuditService implements OnModuleInit, OnModuleDestroy {
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly db: DbService) {}

  onModuleInit(): void {
    this.purgeExpired();
    this.timer = setInterval(() => this.purgeExpired(), CLEANUP_INTERVAL_MS);
    // The cleanup must never keep the process alive on its own.
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  record(tenantId: string, actor: string | null, action: string, target: string | null, ip: string | null): void {
    this.db.run(
      "INSERT INTO audit_logs (tenant_id, actor, action, target, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      tenantId,
      actor,
      action,
      target,
      ip,
      new Date().toISOString()
    );
  }

  list(tenantId: string, query: AuditQuery = {}): AuditPage {
    const limit = query.limit ?? 50;
    const offset = query.offset ?? 0;
    const action = query.action ?? null;
    const where = action ? "tenant_id = ? AND action = ?" : "tenant_id = ?";
    const params: unknown[] = action ? [tenantId, action] : [tenantId];

    const total =
      this.db.get<{ total: number }>(`SELECT COUNT(*) AS total FROM audit_logs WHERE ${where}`, ...params)?.total ?? 0;
    const items = this.db.all<AuditEntry>(
      `SELECT * FROM audit_logs WHERE ${where} ORDER BY id DESC LIMIT ? OFFSET ?`,
      ...params,
      limit,
      offset
    );
    return { items, total, limit, offset, retentionDays: config.auditRetentionDays };
  }

  /**
   * Deletes entries older than the retention window for one workspace. A
   * window of zero removes every entry. The removal itself is audited.
   */
  purge(tenantId: string, days: number, actor: string, ip: string | null): number {
    const deleted =
      days <= 0
        ? this.db.run("DELETE FROM audit_logs WHERE tenant_id = ?", tenantId).changes
        : this.db.run(
            "DELETE FROM audit_logs WHERE tenant_id = ? AND created_at < ?",
            tenantId,
            new Date(Date.now() - days * DAY_MS).toISOString()
          ).changes;
    if (deleted > 0) {
      this.record(tenantId, actor, "audit.purged", `entries:${deleted}`, ip);
    }
    return deleted;
  }

  /** Runs on start up and daily; a retention of zero keeps history forever. */
  purgeExpired(): number {
    const days = config.auditRetentionDays;
    if (!Number.isFinite(days) || days <= 0) {
      return 0;
    }
    const cutoff = new Date(Date.now() - days * DAY_MS).toISOString();
    const tenants = this.db.all<{ tenant_id: string }>("SELECT DISTINCT tenant_id FROM audit_logs");
    let removed = 0;
    for (const row of tenants) {
      const deleted = this.db.run(
        "DELETE FROM audit_logs WHERE tenant_id = ? AND created_at < ?",
        row.tenant_id,
        cutoff
      ).changes;
      if (deleted > 0) {
        this.record(row.tenant_id, "system", "audit.purged", `entries:${deleted}`, null);
        removed += deleted;
      }
    }
    return removed;
  }
}
