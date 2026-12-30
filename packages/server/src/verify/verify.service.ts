import { Injectable } from "@nestjs/common";
import { WatermarkPayload, minutesToDate, scanBinary, scanText } from "@vmark/core";

import { DbService } from "../db";
import { QuotaService } from "../common/quota.service";
import { LoadedKey, KeysService } from "../keys/keys.service";

export interface ScanFileInput {
  name: string;
  content: string;
}

export interface ArtifactFileInput {
  name: string;
  data: Buffer;
}

interface ScannedFile {
  name: string;
  candidates: number;
  hits: Array<{ payload: WatermarkPayload; keyIndex: number; container: string | null }>;
}

interface SnippetLookup {
  serial: number;
  tenant_id: string;
  project_id: string;
  language: string;
  class_name: string;
  note: string | null;
  status: string;
  issued_at: string;
  project_name: string | null;
  project_serial: number | null;
  tenant_name: string | null;
}

const MAX_FILENAME = 500;

@Injectable()
export class VerifyService {
  constructor(
    private readonly db: DbService,
    private readonly keys: KeysService,
    private readonly quotas: QuotaService
  ) {}

  private lookup(snippetSerial: number): SnippetLookup | undefined {
    return this.db.get<SnippetLookup>(
      `SELECT s.serial, s.tenant_id, s.project_id, s.language, s.class_name, s.note,
              s.status, s.issued_at, p.name AS project_name, p.serial AS project_serial,
              t.name AS tenant_name
         FROM snippets s
         LEFT JOIN projects p ON p.id = s.project_id
         LEFT JOIN tenants t ON t.id = s.tenant_id
        WHERE s.serial = ?`,
      snippetSerial
    );
  }

  scan(tenantId: string, files: ScanFileInput[], source: string, ip: string) {
    this.quotas.assert(tenantId, "verifications");
    const keys: LoadedKey[] = this.keys.loadForTenant(tenantId);
    const keyBuffers = keys.map((key) => key.raw);

    const scanned: ScannedFile[] = files.map((file) => {
      const result = scanText(file.content, keyBuffers);
      return {
        name: file.name,
        candidates: result.candidates,
        hits: result.hits.map((hit) => ({
          payload: hit.payload,
          keyIndex: hit.keyIndex,
          container: null,
        })),
      };
    });

    return this.record(tenantId, source, ip, keys, scanned);
  }

  /**
   * Scans compiled output: assemblies, class files, bytecode modules and
   * native blobs. The payload lives in the compiler generated constants, so
   * the artifact never has to match a source file on disk.
   */
  scanArtifacts(tenantId: string, files: ArtifactFileInput[], source: string, ip: string) {
    this.quotas.assert(tenantId, "verifications");
    const keys: LoadedKey[] = this.keys.loadForTenant(tenantId);
    const keyBuffers = keys.map((key) => key.raw);

    const scanned: ScannedFile[] = files.map((file) => {
      const result = scanBinary(file.data, keyBuffers);
      return {
        name: file.name,
        candidates: result.candidates,
        hits: result.hits.map((hit) => ({
          payload: hit.payload,
          keyIndex: hit.keyIndex,
          container: hit.format,
        })),
      };
    });

    return this.record(tenantId, source, ip, keys, scanned);
  }

  private record(
    tenantId: string,
    source: string,
    ip: string,
    keys: LoadedKey[],
    files: ScannedFile[]
  ) {
    let candidates = 0;
    let matches = 0;
    const scannedAt = new Date().toISOString();

    const results = files.map((file) => {
      candidates += file.candidates;
      matches += file.hits.length;

      return {
        name: file.name,
        candidates: file.candidates,
        matches: file.hits.map((hit) => {
          const key = keys[hit.keyIndex];
          const record = this.lookup(hit.payload.snippetId);
          const consistent =
            !!record && record.project_serial === hit.payload.projectId;
          return {
            snippetSerial: hit.payload.snippetId,
            projectSerial: hit.payload.projectId,
            snippetSeq: hit.payload.snippetSeq,
            issuedAt: minutesToDate(hit.payload.issuedAtMinutes).toISOString(),
            container: hit.container,
            keyId: key.id,
            keyLabel: key.label,
            integrity: "verified",
            known: consistent,
            owner: consistent ? record?.tenant_name ?? null : null,
            projectId: consistent ? record?.project_id ?? null : null,
            projectName: consistent ? record?.project_name ?? null : null,
            language: consistent ? record?.language ?? null : null,
            className: consistent ? record?.class_name ?? null : null,
            note: consistent ? record?.note ?? null : null,
            status: consistent ? record?.status ?? null : null,
            recordedIssuedAt: consistent ? record?.issued_at ?? null : null,
          };
        }),
      };
    });

    const filename = files
      .map((file) => file.name)
      .join(", ")
      .slice(0, MAX_FILENAME);

    this.db.run(
      `INSERT INTO verifications (tenant_id, source, filename, candidates, matched, detail, ip, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      tenantId,
      source,
      filename,
      candidates,
      matches,
      JSON.stringify(results.map((file) => ({ name: file.name, matches: file.matches.length }))),
      ip,
      scannedAt
    );

    return {
      scannedAt,
      keyCount: keys.length,
      totals: { files: files.length, candidates, matches },
      files: results,
    };
  }

  history(tenantId: string, limit: number) {
    const rows = this.db.all<{
      id: number;
      source: string;
      filename: string | null;
      candidates: number;
      matched: number;
      ip: string | null;
      created_at: string;
    }>(
      "SELECT id, source, filename, candidates, matched, ip, created_at FROM verifications WHERE tenant_id = ? ORDER BY id DESC LIMIT ?",
      tenantId,
      limit
    );
    return rows.map((row) => ({
      id: row.id,
      source: row.source,
      filename: row.filename,
      candidates: row.candidates,
      matched: row.matched,
      ip: row.ip,
      createdAt: row.created_at,
    }));
  }
}
