import { ForbiddenException, Injectable } from "@nestjs/common";

import { DbService } from "../db";

export interface QuotaLimits {
  maxMembers: number;
  maxProjects: number;
  maxSnippets: number;
  maxVerificationsMonth: number;
}

export interface QuotaUsage {
  members: number;
  projects: number;
  snippets: number;
  verifications: number;
}

export type QuotaMetric = keyof QuotaUsage;

interface QuotaRow {
  tenant_id: string;
  max_members: number;
  max_projects: number;
  max_snippets: number;
  max_verifications_month: number;
  updated_at: string;
}

export const DEFAULT_LIMITS: QuotaLimits = {
  maxMembers: 5,
  maxProjects: 10,
  maxSnippets: 50,
  maxVerificationsMonth: 1000,
};

const METRIC_LABELS: Record<QuotaMetric, string> = {
  members: "workspace members",
  projects: "projects",
  snippets: "active carriers",
  verifications: "verification runs this month",
};

/** Upper bounds accepted when a workspace owner edits its limits. */
const LIMIT_RANGES: Record<keyof QuotaLimits, [number, number]> = {
  maxMembers: [1, 200],
  maxProjects: [1, 500],
  maxSnippets: [1, 5000],
  maxVerificationsMonth: [10, 1000000],
};

function monthStart(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

@Injectable()
export class QuotaService {
  constructor(private readonly db: DbService) {}

  private row(tenantId: string): QuotaRow {
    const existing = this.db.get<QuotaRow>("SELECT * FROM tenant_quotas WHERE tenant_id = ?", tenantId);
    if (existing) {
      return existing;
    }
    this.db.run(
      `INSERT INTO tenant_quotas
        (tenant_id, max_members, max_projects, max_snippets, max_verifications_month, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      tenantId,
      DEFAULT_LIMITS.maxMembers,
      DEFAULT_LIMITS.maxProjects,
      DEFAULT_LIMITS.maxSnippets,
      DEFAULT_LIMITS.maxVerificationsMonth,
      new Date().toISOString()
    );
    return this.db.get<QuotaRow>("SELECT * FROM tenant_quotas WHERE tenant_id = ?", tenantId)!;
  }

  limits(tenantId: string): QuotaLimits {
    const row = this.row(tenantId);
    return {
      maxMembers: row.max_members,
      maxProjects: row.max_projects,
      maxSnippets: row.max_snippets,
      maxVerificationsMonth: row.max_verifications_month,
    };
  }

  usage(tenantId: string): QuotaUsage {
    const count = (sql: string, ...params: any[]): number =>
      this.db.get<{ total: number }>(sql, ...params)?.total ?? 0;

    return {
      members: count("SELECT COUNT(*) AS total FROM users WHERE tenant_id = ?", tenantId),
      projects: count(
        "SELECT COUNT(*) AS total FROM projects WHERE tenant_id = ? AND archived_at IS NULL",
        tenantId
      ),
      snippets: count(
        "SELECT COUNT(*) AS total FROM snippets WHERE tenant_id = ? AND status = 'active'",
        tenantId
      ),
      verifications: count(
        "SELECT COUNT(*) AS total FROM verifications WHERE tenant_id = ? AND created_at >= ?",
        tenantId,
        monthStart()
      ),
    };
  }

  snapshot(tenantId: string) {
    return { limits: this.limits(tenantId), usage: this.usage(tenantId) };
  }

  /**
   * Refuses an operation that would push a metric past its limit. `extra`
   * accounts for rows that are about to be created by the same request.
   */
  assert(tenantId: string, metric: QuotaMetric, extra = 0): void {
    const limits = this.limits(tenantId);
    const limit = {
      members: limits.maxMembers,
      projects: limits.maxProjects,
      snippets: limits.maxSnippets,
      verifications: limits.maxVerificationsMonth,
    }[metric];
    const used = this.usage(tenantId)[metric] + extra;

    if (used >= limit) {
      throw new ForbiddenException(
        `Quota reached for ${METRIC_LABELS[metric]}: ${used} of ${limit}. Raise the limit in Settings to continue.`
      );
    }
  }

  update(tenantId: string, patch: Record<string, unknown>): QuotaLimits {
    const current = this.limits(tenantId);
    const next: QuotaLimits = { ...current };

    for (const key of Object.keys(LIMIT_RANGES) as Array<keyof QuotaLimits>) {
      if (patch[key] === undefined) {
        continue;
      }
      const parsed = Number(patch[key]);
      const [minimum, maximum] = LIMIT_RANGES[key];
      if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
        throw new ForbiddenException(`${key} must be a whole number between ${minimum} and ${maximum}`);
      }
      next[key] = parsed;
    }

    this.db.run(
      `UPDATE tenant_quotas
          SET max_members = ?, max_projects = ?, max_snippets = ?, max_verifications_month = ?, updated_at = ?
        WHERE tenant_id = ?`,
      next.maxMembers,
      next.maxProjects,
      next.maxSnippets,
      next.maxVerificationsMonth,
      new Date().toISOString(),
      tenantId
    );

    return this.limits(tenantId);
  }
}
