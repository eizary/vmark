import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { compareVersions, isValidVersion } from "@vmark/core";

import { DbService } from "../db";
import { AuditService } from "../common/audit.service";
import { randomId } from "../common/crypto";
import { optionalString, requireString } from "../common/validate";
import { LicensesService } from "../licenses/licenses.service";
import { ProjectsService } from "../projects/projects.service";

interface ReleaseRow {
  serial: number;
  id: string;
  tenant_id: string;
  project_id: string;
  version: string;
  min_version: string | null;
  notes: string | null;
  download_url: string | null;
  revoke_older: number;
  revoked_count: number;
  created_by: string | null;
  created_at: string;
}

export interface ReleaseRecord {
  id: string;
  projectId: string;
  version: string;
  minVersion: string;
  notes: string | null;
  downloadUrl: string | null;
  revokeOlder: boolean;
  revokedCount: number;
  createdBy: string | null;
  createdAt: string;
}

/** What a client needs to decide whether it must update. */
export interface ReleaseManifest {
  projectId: string;
  version: string;
  minVersion: string;
  notes: string | null;
  downloadUrl: string | null;
  publishedAt: string;
}

function publicRelease(row: ReleaseRow): ReleaseRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    version: row.version,
    minVersion: row.min_version ?? row.version,
    notes: row.notes,
    downloadUrl: row.download_url,
    revokeOlder: row.revoke_older === 1,
    revokedCount: row.revoked_count,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

@Injectable()
export class ReleasesService {
  constructor(
    private readonly db: DbService,
    private readonly projects: ProjectsService,
    private readonly licenses: LicensesService,
    private readonly audit: AuditService
  ) {}

  private latestRow(projectId: string): ReleaseRow | undefined {
    return this.db.get<ReleaseRow>(
      "SELECT * FROM releases WHERE project_id = ? ORDER BY serial DESC LIMIT 1",
      projectId
    );
  }

  list(tenantId: string, projectId: string): ReleaseRecord[] {
    this.projects.require(tenantId, projectId);
    const rows = this.db.all<ReleaseRow>(
      "SELECT * FROM releases WHERE tenant_id = ? AND project_id = ? ORDER BY serial DESC",
      tenantId,
      projectId
    );
    return rows.map(publicRelease);
  }

  /** Latest publish of a project, readable without console credentials. */
  manifest(projectId: string): ReleaseManifest {
    const project = this.db.get<{ id: string }>(
      "SELECT id FROM projects WHERE id = ? AND archived_at IS NULL",
      projectId
    );
    if (!project) {
      throw new NotFoundException("Project not found");
    }
    const latest = this.latestRow(projectId);
    if (!latest) {
      throw new NotFoundException("No release has been published for this project");
    }
    return {
      projectId,
      version: latest.version,
      minVersion: latest.min_version ?? latest.version,
      notes: latest.notes,
      downloadUrl: latest.download_url,
      publishedAt: latest.created_at,
    };
  }

  /**
   * Publishes a new application version. Clients below `minVersion` are
   * refused at activation and heartbeat. When asked, licences issued for a
   * version below that floor are revoked and their seats are freed.
   */
  publish(
    tenantId: string,
    projectId: string,
    body: Record<string, unknown>,
    actor: string,
    ip: string
  ): ReleaseRecord {
    const project = this.projects.require(tenantId, projectId);
    const version = requireString(body.version, "version", 40);
    if (!isValidVersion(version)) {
      throw new BadRequestException("version must look like 1.2.3");
    }

    const latest = this.latestRow(projectId);
    if (latest && compareVersions(version, latest.version) <= 0) {
      throw new BadRequestException(`version must be greater than the published release ${latest.version}`);
    }

    const minVersionInput = optionalString(body.minVersion, "minVersion", 40);
    const minVersion = minVersionInput?.trim() ?? version;
    if (!isValidVersion(minVersion)) {
      throw new BadRequestException("minVersion must look like 1.2.3");
    }
    if (compareVersions(minVersion, version) > 0) {
      throw new BadRequestException("minVersion cannot be newer than version");
    }

    const notes = optionalString(body.notes, "notes", 1000);
    const downloadUrl = optionalString(body.downloadUrl, "downloadUrl", 500);
    if (downloadUrl !== null && !/^https?:\/\/\S+$/i.test(downloadUrl)) {
      throw new BadRequestException("downloadUrl must start with http:// or https://");
    }
    const revokeOlder = body.revokeOlder === true;

    const row: ReleaseRow = {
      serial: 0,
      id: randomId(),
      tenant_id: tenantId,
      project_id: projectId,
      version,
      min_version: minVersion,
      notes,
      download_url: downloadUrl,
      revoke_older: revokeOlder ? 1 : 0,
      revoked_count: 0,
      created_by: actor,
      created_at: new Date().toISOString(),
    };

    this.db.transaction(() => {
      const revoked = revokeOlder
        ? this.licenses.autoRevokeBelowProject(tenantId, projectId, minVersion)
        : [];
      row.revoked_count = revoked.length;

      this.db.run(
        `INSERT INTO releases
          (id, tenant_id, project_id, version, min_version, notes, download_url, revoke_older, revoked_count, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        row.id,
        row.tenant_id,
        row.project_id,
        row.version,
        row.min_version,
        row.notes,
        row.download_url,
        row.revoke_older,
        row.revoked_count,
        row.created_by,
        row.created_at
      );

      this.audit.record(tenantId, actor, "release.published", `release:${project.name}@${version}`, ip);
      for (const entry of revoked) {
        this.audit.record(tenantId, actor, "license.auto_revoked", `license:${entry.lid}`, ip);
      }
    });

    return publicRelease(row);
  }
}
