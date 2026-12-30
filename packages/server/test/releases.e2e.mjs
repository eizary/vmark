#!/usr/bin/env node
/**
 * End to end checks for release publishing, automatic revocation and the
 * version gate. Runs against VMARK_E2E_BASE when set, otherwise starts a
 * throwaway server on a temporary database.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(here, "..");
const port = 4127;

let base = process.env.VMARK_E2E_BASE ?? null;
let child = null;
let dbPath = null;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForHealth(timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${base}/api/v1/health`);
      if (response.ok) {
        return;
      }
    } catch {
      // server not up yet
    }
    await sleep(300);
  }
  throw new Error("Server did not become healthy");
}

async function startServer() {
  if (base) {
    return;
  }
  base = `http://127.0.0.1:${port}`;
  dbPath = path.join(os.tmpdir(), `vmark-release-e2e-${process.pid}-${Date.now()}.db`);
  child = spawn(process.execPath, [path.join(serverRoot, "dist", "main.js")], {
    cwd: serverRoot,
    env: {
      ...process.env,
      VW_PORT: String(port),
      VW_DB_PATH: dbPath,
      VW_ACTIVATION_TTL: "900",
      VW_JWT_SECRET: "release-e2e-jwt",
      VW_KEY_ENCRYPTION_SECRET: "release-e2e-key",
    },
    stdio: ["ignore", "ignore", "ignore"],
  });
  await waitForHealth();
}

async function stopServer() {
  if (child) {
    child.kill();
    await new Promise((resolve) => child.once("exit", resolve));
  }
  if (dbPath) {
    for (const suffix of ["", "-wal", "-shm"]) {
      fs.rmSync(`${dbPath}${suffix}`, { force: true });
    }
  }
}

let passed = 0;

function ok(name, condition, detail) {
  if (!condition) {
    throw new Error(`${name}${detail ? ` :: ${detail}` : ""}`);
  }
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

async function call(method, pathname, options = {}) {
  const headers = { "Content-Type": "application/json" };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  const response = await fetch(`${base}/api/v1${pathname}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (options.expected !== undefined && response.status !== options.expected) {
    throw new Error(
      `${method} ${pathname} expected ${options.expected}, got ${response.status}: ${JSON.stringify(data)}`
    );
  }
  return { status: response.status, data };
}

async function main() {
  await startServer();
  const stamp = Date.now();

  const register = await call("POST", "/auth/register", {
    body: {
      email: `owner-${stamp}@example.com`,
      password: "Passw0rd!123",
      tenantName: "Release E2E",
    },
    expected: 201,
  });
  const token = register.data.accessToken;
  ok("workspace registered", typeof token === "string");

  const project = await call("POST", "/projects", {
    token,
    body: { name: "Versioned App", language: "typescript" },
    expected: 201,
  });
  const projectId = project.data.id;

  const initialKeys = await call("GET", "/licenses/public-keys", { expected: 200 });
  ok(
    "public key set creates the first key on demand",
    initialKeys.data.keys.length === 1 && initialKeys.data.keys[0].active === true
  );

  const beforeManifest = await call("GET", `/projects/${projectId}/releases/manifest`);
  ok("manifest reports an unpublished project", beforeManifest.status === 404, `status ${beforeManifest.status}`);

  const first = await call("POST", `/projects/${projectId}/releases`, {
    token,
    body: { version: "1.0.0" },
    expected: 201,
  });
  ok("default minimum matches the published version", first.data.minVersion === "1.0.0");

  const license = await call("POST", "/licenses", {
    token,
    body: { projectId, seats: 2, days: 30 },
    expected: 201,
  });
  ok("license inherits the release version", license.data.record.appVersion === "1.0.0");

  const activation = await call("POST", "/activations", {
    body: { license: license.data.license, fingerprint: "FP-1", appVersion: "1.0.0" },
    expected: 201,
  });
  ok("client at the released version activates", activation.data.status === "active");

  const raised = await call("POST", `/projects/${projectId}/releases`, {
    token,
    body: { version: "1.1.0", minVersion: "1.0.5", notes: "Security patch" },
    expected: 201,
  });
  ok("minimum supported version can trail the release", raised.data.minVersion === "1.0.5");

  const stale = await call("POST", "/activations/heartbeat", {
    body: { token: activation.data.token, appVersion: "1.0.0" },
  });
  ok("heartbeat below the minimum is rejected", stale.status === 403, `status ${stale.status}`);

  const seatsAfter = await call("GET", `/licenses/${license.data.record.id}/activations`, {
    token,
    expected: 200,
  });
  ok(
    "rejected heartbeat frees the seat",
    seatsAfter.data.seatsUsed === 0 && seatsAfter.data.items[0].releaseReason === "superseded"
  );

  const oldActivation = await call("POST", "/activations", {
    body: { license: license.data.license, fingerprint: "FP-1", appVersion: "1.0.0" },
  });
  ok("activation below the minimum is rejected", oldActivation.status === 403, `status ${oldActivation.status}`);

  const supported = await call("POST", "/activations", {
    body: { license: license.data.license, fingerprint: "FP-1", appVersion: "1.0.5" },
    expected: 201,
  });
  ok("activation at the minimum version succeeds", supported.data.status === "active");

  const revoking = await call("POST", `/projects/${projectId}/releases`, {
    token,
    body: { version: "2.0.0", minVersion: "2.0.0", revokeOlder: true },
    expected: 201,
  });
  ok("publishing revokes licences below the minimum", revoking.data.revokedCount === 1);

  const revoked = await call("GET", `/licenses/${license.data.record.id}`, { token, expected: 200 });
  ok("old licence is marked revoked", revoked.data.status === "revoked");

  const newest = await call("POST", "/licenses", {
    token,
    body: { projectId, seats: 2, days: 30 },
    expected: 201,
  });
  ok("new licence uses the newest release", newest.data.record.appVersion === "2.0.0");

  const current = await call("POST", "/activations", {
    body: { license: newest.data.license, fingerprint: "FP-2", appVersion: "2.0.0" },
    expected: 201,
  });
  ok("updated client activates", current.data.status === "active");

  const kept = await call("POST", `/projects/${projectId}/releases`, {
    token,
    body: {
      version: "2.1.0",
      minVersion: "2.0.0",
      revokeOlder: true,
      notes: "Latest build",
      downloadUrl: "https://example.com/app.exe",
    },
    expected: 201,
  });
  ok("licences at the minimum are kept", kept.data.revokedCount === 0);

  const manifest = await call("GET", `/projects/${projectId}/releases/manifest`, { expected: 200 });
  ok(
    "manifest exposes version, minimum, notes and download",
    manifest.data.version === "2.1.0" &&
      manifest.data.minVersion === "2.0.0" &&
      manifest.data.notes === "Latest build" &&
      manifest.data.downloadUrl === "https://example.com/app.exe"
  );

  const manual = await call("POST", `/licenses/${newest.data.record.id}/revoke`, {
    token,
    expected: 201,
  });
  ok("manual revocation succeeds", manual.data.revoked === true);

  const manualSeats = await call("GET", `/licenses/${newest.data.record.id}/activations`, {
    token,
    expected: 200,
  });
  ok(
    "manual revocation frees seats",
    manualSeats.data.seatsUsed === 0 && manualSeats.data.items[0].releaseReason === "revoked"
  );

  const badAppVersion = await call("POST", "/licenses", {
    token,
    body: { projectId, appVersion: "release-one" },
  });
  ok("malformed licence version is rejected", badAppVersion.status === 400, `status ${badAppVersion.status}`);

  const minTooNew = await call("POST", `/projects/${projectId}/releases`, {
    token,
    body: { version: "2.2.0", minVersion: "2.3.0" },
  });
  ok("minimum above the release is rejected", minTooNew.status === 400, `status ${minTooNew.status}`);

  const rollback = await call("POST", `/projects/${projectId}/releases`, {
    token,
    body: { version: "1.9.0" },
  });
  ok("rollback is rejected", rollback.status === 400, `status ${rollback.status}`);

  const anonymousList = await call("GET", `/projects/${projectId}/releases`);
  ok("anonymous release listing is rejected", anonymousList.status === 401);

  const registerB = await call("POST", "/auth/register", {
    body: {
      email: `other-${stamp}@example.com`,
      password: "Passw0rd!123",
      tenantName: "Release E2E Other",
    },
    expected: 201,
  });
  const foreignList = await call("GET", `/projects/${projectId}/releases`, {
    token: registerB.data.accessToken,
  });
  ok("another workspace cannot read releases", foreignList.status === 404, `status ${foreignList.status}`);

  const audit = await call("GET", "/audit?limit=100", { token, expected: 200 });
  const actions = audit.data.items.map((entry) => entry.action);
  ok("releases are audited", actions.filter((action) => action === "release.published").length >= 4);
  ok("automatic revocation is audited", actions.includes("license.auto_revoked"));
  ok("rejected activations are audited", actions.includes("activation.rejected"));

  const licensePage = await call("GET", "/licenses?limit=1&offset=0", { token, expected: 200 });
  ok(
    "licence list is paginated",
    Array.isArray(licensePage.data.items) &&
      licensePage.data.items.length === 1 &&
      licensePage.data.total >= 2 &&
      licensePage.data.limit === 1
  );

  const licensePageTwo = await call("GET", "/licenses?limit=1&offset=1", { token, expected: 200 });
  ok("licence offset advances", licensePageTwo.data.items[0].id !== licensePage.data.items[0].id);

  const revokedOnly = await call("GET", "/licenses?status=revoked&limit=100", { token, expected: 200 });
  ok(
    "licence list filters by status",
    revokedOnly.data.total > 0 &&
      revokedOnly.data.total === revokedOnly.data.items.length &&
      revokedOnly.data.items.every((item) => item.status === "revoked")
  );

  const site = await fetch(`${base}/site/`);
  const siteHtml = await site.text();
  ok("marketing site is served", site.status === 200 && siteHtml.includes("VMark"));

  const beforeKeys = await call("GET", "/licenses/public-keys", { expected: 200 });
  ok(
    "public key set is reachable without a session",
    beforeKeys.data.keys.length === 1 && beforeKeys.data.keys[0].active === true
  );
  const oldKid = beforeKeys.data.keys[0].kid;

  const fresh = await call("POST", "/licenses", {
    token,
    body: { projectId, seats: 1, days: 30 },
    expected: 201,
  });

  const rotated = await call("POST", "/licenses/signing-key/rotate", { token, expected: 201 });
  ok(
    "rotation activates exactly one new key",
    rotated.data.key.kid !== oldKid && rotated.data.keys.filter((key) => key.active).length === 1
  );
  ok(
    "retired key stays published",
    rotated.data.keys.some((key) => key.kid === oldKid && key.retiredAt !== null)
  );

  const afterKeys = await call("GET", "/licenses/public-keys", { expected: 200 });
  ok("public key set keeps both keys", afterKeys.data.keys.length === 2);

  const preRotation = await call("POST", "/activations", {
    body: { license: fresh.data.license, fingerprint: "FP-ROTATE", appVersion: "2.1.0" },
    expected: 201,
  });
  ok("licences signed before rotation still activate", preRotation.data.status === "active");

  const rotatedStatusList = await call("GET", "/licenses/status-list", { token, expected: 200 });
  ok("status list is signed with the rotated key", rotatedStatusList.data.kid === rotated.data.key.kid);

  const auditPage = await call("GET", "/audit?limit=5&offset=0", { token, expected: 200 });
  ok(
    "audit log is paginated",
    auditPage.data.items.length === 5 && auditPage.data.total > 5 && auditPage.data.limit === 5
  );

  const auditPageTwo = await call("GET", "/audit?limit=5&offset=5", { token, expected: 200 });
  ok(
    "audit offset advances",
    auditPageTwo.data.items.length > 0 && auditPageTwo.data.items[0].id < auditPage.data.items[4].id
  );

  const purge = await call("POST", "/audit/purge", { token, body: { days: 0 }, expected: 201 });
  ok("purge deletes entries", purge.data.deleted > 0);

  const afterPurge = await call("GET", "/audit?limit=10", { token, expected: 200 });
  ok(
    "purge records itself",
    afterPurge.data.total === 1 && afterPurge.data.items[0].action === "audit.purged"
  );

  let lastStatus = 0;
  for (let attempt = 0; attempt < 21; attempt++) {
    const response = await call("POST", "/auth/login", {
      body: { email: `owner-${stamp}@example.com`, password: "wrong-password" },
    });
    lastStatus = response.status;
  }
  ok("login is rate limited", lastStatus === 429, `status ${lastStatus}`);

  console.log(`\n${passed} checks passed`);
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exitCode = 1;
} finally {
  await stopServer();
}
