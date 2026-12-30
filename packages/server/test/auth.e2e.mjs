#!/usr/bin/env node
/**
 * End to end checks for password changes, one time reset links and session
 * invalidation. Runs against VMARK_E2E_BASE when set.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(here, "..");
const port = 4128;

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
  dbPath = path.join(os.tmpdir(), `vmark-auth-e2e-${process.pid}-${Date.now()}.db`);
  child = spawn(process.execPath, [path.join(serverRoot, "dist", "main.js")], {
    cwd: serverRoot,
    env: {
      ...process.env,
      VW_PORT: String(port),
      VW_DB_PATH: dbPath,
      VW_JWT_SECRET: "auth-e2e-jwt-secret-0123456789abcdef",
      VW_KEY_ENCRYPTION_SECRET: "auth-e2e-key-secret-0123456789abcdef",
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

async function login(email, password) {
  return call("POST", "/auth/login", { body: { email, password } });
}

async function main() {
  await startServer();
  const stamp = Date.now();
  const ownerEmail = `owner-${stamp}@example.com`;
  const ownerPassword = "OwnerPass1!";
  const ownerPassword2 = "OwnerPass2!";

  const register = await call("POST", "/auth/register", {
    body: { email: ownerEmail, password: ownerPassword, tenantName: "Auth E2E" },
    expected: 201,
  });
  const ownerId = register.data.user.id;
  ok("owner account created", typeof register.data.accessToken === "string");

  const wrongCurrent = await call("POST", "/auth/change-password", {
    token: register.data.accessToken,
    body: { currentPassword: "nope", newPassword: ownerPassword2 },
  });
  ok("wrong current password is rejected", wrongCurrent.status === 400, `status ${wrongCurrent.status}`);

  const changed = await call("POST", "/auth/change-password", {
    token: register.data.accessToken,
    body: { currentPassword: ownerPassword, newPassword: ownerPassword2 },
    expected: 201,
  });
  ok("password change returns a fresh session", typeof changed.data.accessToken === "string");

  const staleAccess = await call("GET", "/tenant", { token: register.data.accessToken });
  ok("old access token is invalidated", staleAccess.status === 401, `status ${staleAccess.status}`);

  const oldLogin = await login(ownerEmail, ownerPassword);
  ok("old password no longer works", oldLogin.status === 401, `status ${oldLogin.status}`);

  const newLogin = await login(ownerEmail, ownerPassword2);
  ok("new password works", newLogin.status === 201, `status ${newLogin.status}`);
  const ownerToken = newLogin.data.accessToken;

  const selfReset = await call("POST", "/auth/password-resets", {
    token: ownerToken,
    body: { userId: ownerId },
  });
  ok("admins cannot reset their own account this way", selfReset.status === 400, `status ${selfReset.status}`);

  const memberEmail = `member-${stamp}@example.com`;
  const invited = await call("POST", "/tenant/invitations", {
    token: ownerToken,
    body: { email: memberEmail, role: "member" },
    expected: 201,
  });
  const joined = await call("POST", "/auth/accept-invitation", {
    body: { token: invited.data.token, password: "MemberPass1!" },
    expected: 201,
  });
  const memberToken = joined.data.accessToken;
  const memberId = joined.data.user.id;

  const members = await call("GET", "/tenant/members", { token: ownerToken, expected: 200 });
  const member = members.data.members.find((entry) => entry.id === memberId);
  ok("invited member is listed", Boolean(member) && member.email === memberEmail);

  const memberAttempt = await call("POST", "/auth/password-resets", {
    token: memberToken,
    body: { userId: ownerId },
  });
  ok("members cannot issue reset links", memberAttempt.status === 403, `status ${memberAttempt.status}`);

  const reset = await call("POST", "/auth/password-resets", {
    token: ownerToken,
    body: { userId: memberId },
    expected: 201,
  });
  ok("owner receives a one time reset token", typeof reset.data.token === "string" && reset.data.token.startsWith("vmr_"));

  const consumed = await call("POST", "/auth/reset-password", {
    body: { token: reset.data.token, password: "MemberPass2!" },
    expected: 201,
  });
  ok("reset link signs the member in", consumed.data.user.email === memberEmail);

  const reused = await call("POST", "/auth/reset-password", {
    body: { token: reset.data.token, password: "MemberPass3!" },
  });
  ok("reset link cannot be reused", reused.status === 409, `status ${reused.status}`);

  const staleMember = await call("GET", "/tenant", { token: memberToken });
  ok("member sessions are invalidated after reset", staleMember.status === 401, `status ${staleMember.status}`);

  const memberOldLogin = await login(memberEmail, "MemberPass1!");
  ok("old member password no longer works", memberOldLogin.status === 401, `status ${memberOldLogin.status}`);

  const memberNewLogin = await login(memberEmail, "MemberPass2!");
  ok("new member password works", memberNewLogin.status === 201, `status ${memberNewLogin.status}`);

  const bogus = await call("POST", "/auth/reset-password", {
    body: { token: "vmr_does-not-exist", password: "Whatever1!" },
  });
  ok("unknown reset token is rejected", bogus.status === 404, `status ${bogus.status}`);

  const adminEmail = `admin-${stamp}@example.com`;
  const adminInvite = await call("POST", "/tenant/invitations", {
    token: ownerToken,
    body: { email: adminEmail, role: "admin" },
    expected: 201,
  });
  const adminJoined = await call("POST", "/auth/accept-invitation", {
    body: { token: adminInvite.data.token, password: "AdminPass1!" },
    expected: 201,
  });

  const escalate = await call("POST", "/auth/password-resets", {
    token: adminJoined.data.accessToken,
    body: { userId: ownerId },
  });
  ok("admins cannot reset an owner", escalate.status === 403, `status ${escalate.status}`);

  const ownerResetsAdmin = await call("POST", "/auth/password-resets", {
    token: ownerToken,
    body: { userId: adminJoined.data.user.id },
  });
  ok("owners can reset admins", ownerResetsAdmin.status === 201, `status ${ownerResetsAdmin.status}`);

  const anonymousChange = await call("POST", "/auth/change-password", {
    body: { currentPassword: "x", newPassword: "Whatever1!" },
  });
  ok("password change requires a session", anonymousChange.status === 401, `status ${anonymousChange.status}`);

  const audit = await call("GET", "/audit?limit=100", { token: ownerToken, expected: 200 });
  const actions = audit.data.items.map((entry) => entry.action);
  ok("password change is audited", actions.includes("account.password_changed"));
  ok("reset requests are audited", actions.includes("account.password_reset_requested"));
  ok("resets are audited", actions.includes("account.password_reset"));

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
