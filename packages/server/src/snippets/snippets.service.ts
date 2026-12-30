import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { LANGUAGES, generateSnippet } from "@vmark/core";

import { DbService } from "../db";
import { AuditService } from "../common/audit.service";
import { openSecret } from "../common/crypto";
import { QuotaService } from "../common/quota.service";
import { optionalString, requireOneOf } from "../common/validate";
import { KeysService } from "../keys/keys.service";
import { ProjectsService } from "../projects/projects.service";

export interface SnippetRow {
  serial: number;
  tenant_id: string;
  project_id: string;
  key_version_id: string;
  language: string;
  variant: number;
  file_name: string;
  class_name: string;
  code: string;
  note: string | null;
  status: string;
  issued_at: string;
  revoked_at: string | null;
}

function publicSnippet(row: SnippetRow, includeCode: boolean) {
  return {
    serial: row.serial,
    projectId: row.project_id,
    language: row.language,
    variant: row.variant,
    fileName: row.file_name,
    className: row.class_name,
    note: row.note,
    status: row.status,
    issuedAt: row.issued_at,
    revokedAt: row.revoked_at,
    ...(includeCode ? { code: row.code } : {}),
  };
}

@Injectable()
export class SnippetsService {
  constructor(
    private readonly db: DbService,
    private readonly projects: ProjectsService,
    private readonly keys: KeysService,
    private readonly audit: AuditService,
    private readonly quotas: QuotaService
  ) {}

  list(tenantId: string, projectId: string) {
    this.projects.require(tenantId, projectId);
    const rows = this.db.all<SnippetRow>(
      "SELECT * FROM snippets WHERE tenant_id = ? AND project_id = ? ORDER BY serial DESC",
      tenantId,
      projectId
    );
    return rows.map((row) => publicSnippet(row, false));
  }

  require(tenantId: string, serial: number): SnippetRow {
    const row = this.db.get<SnippetRow>(
      "SELECT * FROM snippets WHERE tenant_id = ? AND serial = ?",
      tenantId,
      serial
    );
    if (!row) {
      throw new NotFoundException("Snippet not found");
    }
    return row;
  }

  get(tenantId: string, serial: number) {
    return publicSnippet(this.require(tenantId, serial), true);
  }

  issue(tenantId: string, projectId: string, body: Record<string, unknown>, actor: string, ip: string) {
    const project = this.projects.require(tenantId, projectId);
    const language = body.language
      ? requireOneOf(body.language, "language", LANGUAGES)
      : project.language;
    const note = optionalString(body.note, "note", 500);

    this.quotas.assert(tenantId, "snippets");

    const key = this.keys.ensureActive(tenantId);
    const keyText = openSecret(key.row.key_sealed);

    const sequence =
      (this.db.get<{ total: number }>(
        "SELECT COUNT(*) AS total FROM snippets WHERE project_id = ?",
        project.id
      )?.total ?? 0) + 1;

    const issuedAt = new Date();
    const inserted = this.db.run(
      `INSERT INTO snippets
        (tenant_id, project_id, key_version_id, language, variant, file_name, class_name, code, note, status, issued_at)
       VALUES (?, ?, ?, ?, 0, 'pending', 'pending', '', ?, 'active', ?)`,
      tenantId,
      project.id,
      key.row.id,
      language,
      note,
      issuedAt.toISOString()
    );

    const serial = inserted.lastInsertRowid;
    if (serial <= 0 || serial > 0xffffffff) {
      throw new BadRequestException("Snippet serial cannot be encoded in a carrier");
    }

    const generated = generateSnippet({
      language,
      key: keyText,
      projectId: project.serial,
      snippetId: serial,
      snippetSeq: sequence,
      issuedAt,
    });

    this.db.run(
      "UPDATE snippets SET variant = ?, file_name = ?, class_name = ?, code = ? WHERE serial = ?",
      generated.variant,
      generated.fileName,
      generated.className,
      generated.code,
      serial
    );

    this.audit.record(
      tenantId,
      actor,
      "snippet.issued",
      `snippet:${serial} project:${project.name}`,
      ip
    );

    return {
      snippet: this.get(tenantId, serial),
      issuedKey: key.created ? keyText : null,
      keyHint: key.row.key_hint,
      payloadTag: generated.tag,
    };
  }

  revoke(tenantId: string, serial: number, actor: string, ip: string) {
    const row = this.require(tenantId, serial);
    this.db.run(
      "UPDATE snippets SET status = 'revoked', revoked_at = ? WHERE serial = ?",
      new Date().toISOString(),
      serial
    );
    this.audit.record(tenantId, actor, "snippet.revoked", `snippet:${serial}`, ip);
    return publicSnippet({ ...row, status: "revoked" }, true);
  }
}
