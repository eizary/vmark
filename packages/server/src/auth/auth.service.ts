import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";

import { DbService } from "../db";
import { AuditService } from "../common/audit.service";
import {
  hashPassword,
  randomId,
  randomToken,
  sha256Hex,
  signJwt,
  verifyJwt,
  verifyPassword,
} from "../common/crypto";
import { QuotaService } from "../common/quota.service";
import { requireEmail, requirePassword, requireString } from "../common/validate";
import { config } from "../config";
import { KeysService } from "../keys/keys.service";

interface UserRow {
  id: string;
  tenant_id: string;
  email: string;
  password_hash: string;
  role: string;
  token_version: number;
  created_at: string;
}

interface PasswordResetRow {
  id: string;
  tenant_id: string;
  user_id: string;
  token_hash: string;
  status: string;
  expires_at: string;
  created_by: string | null;
  created_at: string;
  used_at: string | null;
}

interface TenantRow {
  id: string;
  name: string;
  created_at: string;
}

interface InvitationRow {
  id: string;
  tenant_id: string;
  email: string;
  role: string;
  status: string;
  expires_at: string;
}

function publicUser(row: UserRow) {
  return { id: row.id, email: row.email, role: row.role, createdAt: row.created_at };
}

function publicTenant(row: TenantRow) {
  return { id: row.id, name: row.name, createdAt: row.created_at };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly db: DbService,
    private readonly keys: KeysService,
    private readonly audit: AuditService,
    private readonly quotas: QuotaService
  ) {}

  private issueTokens(user: UserRow) {
    const base = {
      tid: user.tenant_id,
      uid: user.id,
      role: user.role,
      email: user.email,
      tv: user.token_version,
    };
    return {
      accessToken: signJwt({ ...base, typ: "access" }, config.accessTokenTtl),
      refreshToken: signJwt({ ...base, typ: "refresh" }, config.refreshTokenTtl),
      expiresIn: config.accessTokenTtl,
    };
  }

  /** Fresh tokens and profile for a known account, used after credential changes. */
  private sessionFor(userId: string) {
    const user = this.db.get<UserRow>("SELECT * FROM users WHERE id = ?", userId);
    if (!user) {
      throw new UnauthorizedException("Account no longer exists");
    }
    const tenant = this.db.get<TenantRow>("SELECT * FROM tenants WHERE id = ?", user.tenant_id);
    return {
      ...this.issueTokens(user),
      user: publicUser(user),
      tenant: tenant ? publicTenant(tenant) : null,
    };
  }

  register(body: Record<string, unknown>, ip: string) {
    const email = requireEmail(body.email);
    const password = requirePassword(body.password);
    const tenantName = requireString(body.tenantName ?? "Workspace", "tenantName", 120);

    const existing = this.db.get<{ id: string }>("SELECT id FROM users WHERE email = ?", email);
    if (existing) {
      throw new ConflictException("An account with this email already exists");
    }

    const tenant: TenantRow = {
      id: randomId(),
      name: tenantName,
      created_at: new Date().toISOString(),
    };
    const user: UserRow = {
      id: randomId(),
      tenant_id: tenant.id,
      email,
      password_hash: hashPassword(password),
      role: "owner",
      token_version: 0,
      created_at: tenant.created_at,
    };

    this.db.run("INSERT INTO tenants (id, name, created_at) VALUES (?, ?, ?)", tenant.id, tenant.name, tenant.created_at);
    this.db.run(
      "INSERT INTO users (id, tenant_id, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      user.id,
      user.tenant_id,
      user.email,
      user.password_hash,
      user.role,
      user.created_at
    );

    const key = this.keys.ensureActive(tenant.id);
    this.audit.record(tenant.id, email, "account.created", tenant.id, ip);

    return {
      ...this.issueTokens(user),
      user: publicUser(user),
      tenant: publicTenant(tenant),
      verificationKey: key.plaintext,
      verificationKeyHint: key.row.key_hint,
    };
  }

  login(body: Record<string, unknown>, ip: string) {
    const email = requireEmail(body.email);
    const password = typeof body.password === "string" ? body.password : "";

    const user = this.db.get<UserRow>("SELECT * FROM users WHERE email = ?", email);
    if (!user || !verifyPassword(password, user.password_hash)) {
      throw new UnauthorizedException("Email or password is incorrect");
    }

    const tenant = this.db.get<TenantRow>("SELECT * FROM tenants WHERE id = ?", user.tenant_id);
    this.audit.record(user.tenant_id, user.email, "account.login", user.id, ip);

    return {
      ...this.issueTokens(user),
      user: publicUser(user),
      tenant: tenant ? publicTenant(tenant) : null,
    };
  }

  /**
   * Turns a pending invitation into an account. The invite has to be unused,
   * unexpired and within the workspace member quota.
   */
  acceptInvitation(body: Record<string, unknown>, ip: string) {
    const token = requireString(body.token, "token", 200);
    const password = requirePassword(body.password);

    const invitation = this.db.get<InvitationRow>(
      "SELECT id, tenant_id, email, role, status, expires_at FROM invitations WHERE token_hash = ?",
      sha256Hex(token)
    );
    if (!invitation) {
      throw new NotFoundException("This invitation link is not valid");
    }
    if (invitation.status !== "pending") {
      throw new ConflictException("This invitation was already used or revoked");
    }
    if (new Date(invitation.expires_at).getTime() <= Date.now()) {
      this.db.run("UPDATE invitations SET status = 'expired' WHERE id = ?", invitation.id);
      throw new ConflictException("This invitation has expired");
    }
    if (this.db.get<{ id: string }>("SELECT id FROM users WHERE email = ?", invitation.email)) {
      throw new ConflictException("An account with this email already exists");
    }

    this.quotas.assert(invitation.tenant_id, "members");

    const now = new Date().toISOString();
    const user: UserRow = {
      id: randomId(),
      tenant_id: invitation.tenant_id,
      email: invitation.email,
      password_hash: hashPassword(password),
      role: invitation.role,
      token_version: 0,
      created_at: now,
    };

    this.db.run(
      "INSERT INTO users (id, tenant_id, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      user.id,
      user.tenant_id,
      user.email,
      user.password_hash,
      user.role,
      user.created_at
    );
    this.db.run(
      "UPDATE invitations SET status = 'accepted', accepted_at = ? WHERE id = ?",
      now,
      invitation.id
    );
    this.audit.record(user.tenant_id, user.email, "member.joined", user.id, ip);

    const tenant = this.db.get<TenantRow>("SELECT * FROM tenants WHERE id = ?", user.tenant_id);
    return {
      ...this.issueTokens(user),
      user: publicUser(user),
      tenant: tenant ? publicTenant(tenant) : null,
    };
  }

  refresh(body: Record<string, unknown>) {
    const token = requireString(body.refreshToken, "refreshToken", 4096);
    const claims = verifyJwt<{ uid: string; typ: string; tv?: number }>(token);
    if (!claims || claims.typ !== "refresh") {
      throw new UnauthorizedException("Invalid refresh token");
    }
    const user = this.db.get<UserRow>("SELECT * FROM users WHERE id = ?", claims.uid);
    if (!user) {
      throw new UnauthorizedException("Account no longer exists");
    }
    if ((claims.tv ?? 0) !== user.token_version) {
      throw new UnauthorizedException("Session has expired. Sign in again.");
    }
    return { ...this.issueTokens(user), user: publicUser(user) };
  }

  /**
   * Rotates the password of the signed in account. Bumping the token version
   * invalidates every other issued access and refresh token.
   */
  changePassword(
    tenantId: string,
    userId: string,
    body: Record<string, unknown>,
    actor: string,
    ip: string
  ) {
    const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
    const newPassword = requirePassword(body.newPassword);
    const user = this.db.get<UserRow>(
      "SELECT * FROM users WHERE id = ? AND tenant_id = ?",
      userId,
      tenantId
    );
    if (!user) {
      throw new UnauthorizedException("Account no longer exists");
    }
    if (!verifyPassword(currentPassword, user.password_hash)) {
      throw new BadRequestException("Current password is incorrect");
    }
    if (verifyPassword(newPassword, user.password_hash)) {
      throw new BadRequestException("Choose a password different from the current one");
    }

    this.db.run(
      "UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?",
      hashPassword(newPassword),
      user.id
    );
    this.audit.record(tenantId, actor, "account.password_changed", `member:${user.id}`, ip);
    return this.sessionFor(user.id);
  }

  /**
   * Creates a one time reset link for a workspace member. The plaintext token
   * is returned once; only its hash is stored.
   */
  createPasswordReset(
    tenantId: string,
    actorId: string | null,
    actorRole: string,
    body: Record<string, unknown>,
    actor: string,
    ip: string
  ) {
    const memberId = requireString(body.userId, "userId", 64);
    const target = this.db.get<UserRow>(
      "SELECT * FROM users WHERE id = ? AND tenant_id = ?",
      memberId,
      tenantId
    );
    if (!target) {
      throw new NotFoundException("Member not found");
    }
    if (target.id === actorId) {
      throw new BadRequestException("Use change password to update your own account");
    }
    // Admins may only reset regular members; owners can reset any non-owner.
    if (target.role !== "member" && actorRole !== "owner") {
      throw new ForbiddenException("Your role cannot perform this action");
    }

    const token = `vmr_${randomToken(32)}`;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + config.passwordResetTtlSeconds * 1000).toISOString();

    this.db.transaction(() => {
      this.db.run(
        "UPDATE password_resets SET status = 'revoked' WHERE user_id = ? AND status = 'pending'",
        target.id
      );
      this.db.run(
        `INSERT INTO password_resets
          (id, tenant_id, user_id, token_hash, status, expires_at, created_by, created_at, used_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        randomId(),
        tenantId,
        target.id,
        sha256Hex(token),
        "pending",
        expiresAt,
        actor,
        now.toISOString(),
        null
      );
    });

    this.audit.record(tenantId, actor, "account.password_reset_requested", `member:${target.id}`, ip);
    return { token, expiresAt, email: target.email };
  }

  /** Consumes a reset link, rotates the password and signs the member in. */
  resetPassword(body: Record<string, unknown>, ip: string) {
    const token = requireString(body.token, "token", 200);
    const password = requirePassword(body.password);

    const reset = this.db.get<PasswordResetRow>(
      "SELECT * FROM password_resets WHERE token_hash = ?",
      sha256Hex(token)
    );
    if (!reset) {
      throw new NotFoundException("This password reset link is not valid");
    }
    if (reset.status !== "pending") {
      throw new ConflictException("This password reset link was already used");
    }
    if (new Date(reset.expires_at).getTime() <= Date.now()) {
      this.db.run("UPDATE password_resets SET status = 'expired' WHERE id = ?", reset.id);
      throw new ConflictException("This password reset link has expired");
    }

    const user = this.db.get<UserRow>(
      "SELECT * FROM users WHERE id = ? AND tenant_id = ?",
      reset.user_id,
      reset.tenant_id
    );
    if (!user) {
      throw new NotFoundException("This password reset link is not valid");
    }

    const now = new Date().toISOString();
    this.db.transaction(() => {
      this.db.run(
        "UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?",
        hashPassword(password),
        user.id
      );
      this.db.run(
        "UPDATE password_resets SET status = 'used', used_at = ? WHERE id = ?",
        now,
        reset.id
      );
      this.db.run(
        "UPDATE password_resets SET status = 'revoked' WHERE user_id = ? AND status = 'pending'",
        user.id
      );
    });

    this.audit.record(user.tenant_id, user.email, "account.password_reset", `member:${user.id}`, ip);
    return this.sessionFor(user.id);
  }

  me(userId: string | null) {
    if (!userId) {
      throw new UnauthorizedException("This endpoint requires a user session");
    }
    const user = this.db.get<UserRow>("SELECT * FROM users WHERE id = ?", userId);
    if (!user) {
      throw new UnauthorizedException("Account no longer exists");
    }
    const tenant = this.db.get<TenantRow>("SELECT * FROM tenants WHERE id = ?", user.tenant_id);
    return { user: publicUser(user), tenant: tenant ? publicTenant(tenant) : null };
  }
}
