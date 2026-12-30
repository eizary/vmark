import { Injectable, NotFoundException } from "@nestjs/common";
import { LANGUAGES, WatermarkLanguage } from "@vmark/core";

import { DbService } from "../db";
import { AuditService } from "../common/audit.service";
import { QuotaService } from "../common/quota.service";
import { optionalString, requireOneOf, requireString } from "../common/validate";
import { randomId } from "../common/crypto";

export interface ProjectRow {
  serial: number;
  id: string;
  tenant_id: string;
  name: string;
  language: WatermarkLanguage;
  note: string | null;
  created_at: string;
  archived_at: string | null;
}

export function publicProject(row: ProjectRow) {
  return {
    id: row.id,
    serial: row.serial,
    name: row.name,
    language: row.language,
    note: row.note,
    createdAt: row.created_at,
  };
}

@Injectable()
export class ProjectsService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly quotas: QuotaService
  ) {}

  list(tenantId: string) {
    const rows = this.db.all<ProjectRow>(
      "SELECT * FROM projects WHERE tenant_id = ? AND archived_at IS NULL ORDER BY serial DESC",
      tenantId
    );
    return rows.map((row) => ({
      ...publicProject(row),
      snippetCount:
        this.db.get<{ total: number }>("SELECT COUNT(*) AS total FROM snippets WHERE project_id = ?", row.id)
          ?.total ?? 0,
      lastIssuedAt:
        this.db.get<{ issued_at: string }>(
          "SELECT issued_at FROM snippets WHERE project_id = ? ORDER BY serial DESC LIMIT 1",
          row.id
        )?.issued_at ?? null,
    }));
  }

  require(tenantId: string, id: string): ProjectRow {
    const row = this.db.get<ProjectRow>(
      "SELECT * FROM projects WHERE id = ? AND tenant_id = ? AND archived_at IS NULL",
      id,
      tenantId
    );
    if (!row) {
      throw new NotFoundException("Project not found");
    }
    return row;
  }

  get(tenantId: string, id: string) {
    const row = this.require(tenantId, id);
    return {
      ...publicProject(row),
      snippetCount:
        this.db.get<{ total: number }>("SELECT COUNT(*) AS total FROM snippets WHERE project_id = ?", row.id)
          ?.total ?? 0,
    };
  }

  create(tenantId: string, body: Record<string, unknown>, actor: string, ip: string) {
    const name = requireString(body.name, "name", 120);
    const language = requireOneOf(body.language, "language", LANGUAGES);
    const note = optionalString(body.note, "note", 1000);

    this.quotas.assert(tenantId, "projects");

    const id = randomId();
    this.db.run(
      "INSERT INTO projects (id, tenant_id, name, language, note, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      id,
      tenantId,
      name,
      language,
      note,
      new Date().toISOString()
    );
    this.audit.record(tenantId, actor, "project.created", `project:${name}`, ip);
    return this.get(tenantId, id);
  }

  update(tenantId: string, id: string, body: Record<string, unknown>, actor: string, ip: string) {
    const row = this.require(tenantId, id);
    const name = body.name === undefined ? row.name : requireString(body.name, "name", 120);
    const note = body.note === undefined ? row.note : optionalString(body.note, "note", 1000);
    this.db.run("UPDATE projects SET name = ?, note = ? WHERE id = ?", name, note, id);
    this.audit.record(tenantId, actor, "project.updated", `project:${name}`, ip);
    return this.get(tenantId, id);
  }

  remove(tenantId: string, id: string, actor: string, ip: string) {
    const row = this.require(tenantId, id);
    this.db.run("DELETE FROM snippets WHERE project_id = ?", id);
    this.db.run("DELETE FROM projects WHERE id = ?", id);
    this.audit.record(tenantId, actor, "project.deleted", `project:${row.name}`, ip);
    return { deleted: true };
  }
}
