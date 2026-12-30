import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

const dbPath = path.join(os.tmpdir(), `vmark-releases-${process.pid}-${Date.now()}.db`);
process.env.VW_DB_PATH = dbPath;
process.env.VW_ACTIVATION_TTL = "900";

async function bootstrap() {
  const { DbService } = await import("../db");
  const { AuditService } = await import("../common/audit.service");
  const { QuotaService } = await import("../common/quota.service");
  const { ProjectsService } = await import("../projects/projects.service");
  const { LicensesService } = await import("../licenses/licenses.service");
  const { ReleasesService } = await import("../releases/releases.service");
  const { ActivationsService } = await import("../activations/activations.service");

  const db = new DbService();
  const audit = new AuditService(db);
  const quotas = new QuotaService(db);
  const projects = new ProjectsService(db, audit, quotas);
  const licenses = new LicensesService(db, projects);
  const releases = new ReleasesService(db, projects, licenses, audit);
  const activations = new ActivationsService(db, licenses, audit);
  return { db, audit, projects, licenses, releases, activations };
}

let ctx: Awaited<ReturnType<typeof bootstrap>>;
let counter = 0;

function statusOf(error: unknown): number {
  return error instanceof Error && "getStatus" in error ? (error as { getStatus: () => number }).getStatus() : 0;
}

function makeProject() {
  counter += 1;
  return ctx.projects.create(
    "tenant-releases",
    { name: `App ${counter}`, language: "typescript" },
    "owner@example.com",
    "127.0.0.1"
  );
}

before(async () => {
  ctx = await bootstrap();
});

after(() => {
  ctx.db.close();
  for (const suffix of ["", "-wal", "-shm"]) {
    fs.rmSync(`${dbPath}${suffix}`, { force: true });
  }
});

describe("release version gating", () => {
  it("gates activation and heartbeat below the minimum supported version", () => {
    const project = makeProject();
    const license = ctx.licenses.issue(
      "tenant-releases",
      { projectId: project.id, seats: 2, days: 30 },
      "owner@example.com"
    );
    ctx.releases.publish(
      "tenant-releases",
      project.id,
      { version: "1.0.0" },
      "owner@example.com",
      "127.0.0.1"
    );

    const activation = ctx.activations.activate(
      { license: license.license, fingerprint: "fp-gate", appVersion: "1.0.0" },
      "127.0.0.1"
    );
    assert.equal(activation.status, "active");

    ctx.releases.publish(
      "tenant-releases",
      project.id,
      { version: "1.1.0", minVersion: "1.0.5" },
      "owner@example.com",
      "127.0.0.1"
    );

    assert.throws(
      () => ctx.activations.heartbeat({ token: activation.token, appVersion: "1.0.0" }, "127.0.0.1"),
      (error) => statusOf(error) === 403
    );

    const seats = ctx.activations.listForLicense("tenant-releases", license.record.id);
    assert.equal(seats.seatsUsed, 0);
    assert.equal(seats.items[0].status, "released");
    assert.equal(seats.items[0].releaseReason, "superseded");

    const rejected = ctx.db.get<{ total: number }>(
      "SELECT COUNT(*) AS total FROM audit_logs WHERE tenant_id = ? AND action = 'activation.rejected'",
      "tenant-releases"
    );
    assert.equal(rejected?.total, 1);

    assert.throws(
      () =>
        ctx.activations.activate(
          { license: license.license, fingerprint: "fp-old", appVersion: "1.0.0" },
          "127.0.0.1"
        ),
      (error) => statusOf(error) === 403
    );

    const updated = ctx.activations.activate(
      { license: license.license, fingerprint: "fp-gate", appVersion: "1.0.5" },
      "127.0.0.1"
    );
    assert.equal(updated.status, "active");
  });

  it("uses the licence version when the client reports none", () => {
    const project = makeProject();
    ctx.releases.publish(
      "tenant-releases",
      project.id,
      { version: "2.0.0", minVersion: "2.0.0" },
      "owner@example.com",
      "127.0.0.1"
    );
    const license = ctx.licenses.issue(
      "tenant-releases",
      { projectId: project.id, seats: 1, days: 30 },
      "owner@example.com"
    );
    assert.equal(license.record.appVersion, "2.0.0");

    const activation = ctx.activations.activate(
      { license: license.license, fingerprint: "fp-inherit" },
      "127.0.0.1"
    );
    assert.equal(activation.status, "active");
  });
});

describe("automatic revocation on publish", () => {
  it("revokes licences below the minimum version and frees their seats", () => {
    const project = makeProject();
    ctx.releases.publish(
      "tenant-releases",
      project.id,
      { version: "1.0.0" },
      "owner@example.com",
      "127.0.0.1"
    );
    const oldLicense = ctx.licenses.issue(
      "tenant-releases",
      { projectId: project.id, seats: 2, days: 30 },
      "owner@example.com"
    );
    ctx.activations.activate(
      { license: oldLicense.license, fingerprint: "fp-old", appVersion: "1.0.0" },
      "127.0.0.1"
    );

    const release = ctx.releases.publish(
      "tenant-releases",
      project.id,
      { version: "1.1.0", minVersion: "1.1.0", revokeOlder: true },
      "owner@example.com",
      "127.0.0.1"
    );
    assert.equal(release.revokedCount, 1);
    assert.equal(ctx.licenses.get("tenant-releases", oldLicense.record.id).status, "revoked");

    const seats = ctx.activations.listForLicense("tenant-releases", oldLicense.record.id);
    assert.equal(seats.seatsUsed, 0);
    assert.equal(seats.items[0].releaseReason, "superseded");

    const keptLicense = ctx.licenses.issue(
      "tenant-releases",
      { projectId: project.id, seats: 1, days: 30 },
      "owner@example.com"
    );
    assert.equal(keptLicense.record.appVersion, "1.1.0");

    const next = ctx.releases.publish(
      "tenant-releases",
      project.id,
      { version: "1.2.0", minVersion: "1.1.0", revokeOlder: true },
      "owner@example.com",
      "127.0.0.1"
    );
    assert.equal(next.revokedCount, 0);
    assert.equal(ctx.licenses.get("tenant-releases", keptLicense.record.id).status, "active");
  });

  it("rejects a version that does not advance or a minimum above it", () => {
    const project = makeProject();
    ctx.releases.publish(
      "tenant-releases",
      project.id,
      { version: "3.0.0" },
      "owner@example.com",
      "127.0.0.1"
    );
    assert.throws(
      () =>
        ctx.releases.publish(
          "tenant-releases",
          project.id,
          { version: "3.0.0" },
          "owner@example.com",
          "127.0.0.1"
        ),
      (error) => statusOf(error) === 400
    );
    assert.throws(
      () =>
        ctx.releases.publish(
          "tenant-releases",
          project.id,
          { version: "3.1.0", minVersion: "3.2.0" },
          "owner@example.com",
          "127.0.0.1"
        ),
      (error) => statusOf(error) === 400
    );
  });
});

describe("release manifest and licences", () => {
  it("exposes the latest release for update checks", () => {
    const project = makeProject();
    ctx.releases.publish(
      "tenant-releases",
      project.id,
      {
        version: "4.0.0",
        minVersion: "3.5.0",
        notes: "Fixes the login crash",
        downloadUrl: "https://example.com/app.exe",
      },
      "owner@example.com",
      "127.0.0.1"
    );

    const manifest = ctx.releases.manifest(project.id);
    assert.equal(manifest.version, "4.0.0");
    assert.equal(manifest.minVersion, "3.5.0");
    assert.equal(manifest.notes, "Fixes the login crash");
    assert.equal(manifest.downloadUrl, "https://example.com/app.exe");
  });

  it("rejects a malformed application version", () => {
    const project = makeProject();
    assert.throws(
      () =>
        ctx.licenses.issue(
          "tenant-releases",
          { projectId: project.id, appVersion: "release-one" },
          "owner@example.com"
        ),
      (error) => statusOf(error) === 400
    );
  });

  it("releases seats when a licence is revoked by hand", () => {
    const project = makeProject();
    const license = ctx.licenses.issue(
      "tenant-releases",
      { projectId: project.id, seats: 1, days: 30 },
      "owner@example.com"
    );
    ctx.activations.activate(
      { license: license.license, fingerprint: "fp-manual", appVersion: "1.0.0" },
      "127.0.0.1"
    );

    ctx.licenses.revoke("tenant-releases", license.record.id);
    const seats = ctx.activations.listForLicense("tenant-releases", license.record.id);
    assert.equal(seats.seatsUsed, 0);
    assert.equal(seats.items[0].status, "released");
    assert.equal(seats.items[0].releaseReason, "revoked");
  });
});

describe("signing key rotation", () => {
  it("retires the old key and keeps issued licences verifiable", () => {
    const before = ctx.licenses.publicKeys();
    const activeBefore = before.filter((key) => key.active);
    assert.equal(activeBefore.length, 1);
    const oldKid = activeBefore[0].kid;

    const license = ctx.licenses.issue("tenant-releases", { seats: 1, days: 30 }, "owner@example.com");
    assert.equal(ctx.licenses.verifyLicenseText(license.license).valid, true);

    const rotated = ctx.licenses.rotateSigningKey();
    assert.notEqual(rotated.key.kid, oldKid);
    assert.equal(rotated.previousKid, oldKid);
    assert.equal(rotated.keys.filter((key) => key.active).length, 1);
    assert.ok(rotated.keys.some((key) => key.kid === oldKid && key.retiredAt !== null));

    const verification = ctx.licenses.verifyLicenseText(license.license);
    assert.equal(verification.valid, true);
    assert.equal(verification.payload?.kid, oldKid);

    const issuedAfter = ctx.licenses.issue("tenant-releases", { seats: 1, days: 30 }, "owner@example.com");
    assert.equal(ctx.licenses.verifyLicenseText(issuedAfter.license).payload?.kid, rotated.key.kid);
  });
});

describe("pagination and retention", () => {
  it("pages licences and filters by status", () => {
    const page = ctx.licenses.list("tenant-releases", { limit: 2, offset: 0 });
    assert.equal(page.items.length, 2);
    assert.equal(page.limit, 2);
    assert.ok(page.total >= 2);

    const next = ctx.licenses.list("tenant-releases", { limit: 2, offset: 2 });
    assert.notEqual(next.items[0]?.id, page.items[0].id);

    const revoked = ctx.licenses.list("tenant-releases", { status: "revoked", limit: 100 });
    assert.ok(revoked.items.length > 0);
    assert.ok(revoked.items.every((item) => item.status === "revoked"));
    assert.equal(revoked.total, revoked.items.length);
  });

  it("pages audit entries and purges with a single audit entry", () => {
    ctx.audit.record("tenant-audit", "owner@example.com", "license.issued", "license:L1", null);
    ctx.audit.record("tenant-audit", "owner@example.com", "license.revoked", "license:L2", null);

    const page = ctx.audit.list("tenant-audit", { limit: 1, offset: 0 });
    assert.equal(page.items.length, 1);
    assert.equal(page.total, 2);
    assert.equal(page.retentionDays, 180);

    const next = ctx.audit.list("tenant-audit", { limit: 1, offset: 1 });
    assert.equal(next.items[0].action, "license.issued");

    const deleted = ctx.audit.purge("tenant-audit", 0, "owner@example.com", null);
    assert.equal(deleted, 2);

    const afterPurge = ctx.audit.list("tenant-audit", { limit: 10, offset: 0 });
    assert.equal(afterPurge.total, 1);
    assert.equal(afterPurge.items[0].action, "audit.purged");
  });
});
