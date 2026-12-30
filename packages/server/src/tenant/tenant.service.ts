import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";

import { DbService } from "../db";
import { newApiKey, randomId, randomToken, sha256Hex } from "../common/crypto";
import { QuotaService } from "../common/quota.service";
import { requireEmail, requireOneOf } from "../common/validate";

export interface TenantRow {
  id: string;
  name: string;
  created_at: string;
}

export interface ApiKeyRow {
  id: string;
  tenant_id: string;
  label: string;
  key_hash: string;
  hint: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

export interface InvitationRow {
  id: string;
  tenant_id: string;
  email: string;
  role: string;
  token_hash: string;
  status: string;
  invited_by: string | null;
  created_at: string;
  expires_at: string;
  accepted_at: string | null;
}

export const INVITE_ROLES = ["admin", "member"] as const;

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function publicInvitation(row: InvitationRow) {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    status: row.status,
    invitedBy: row.invited_by,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    acceptedAt: row.accepted_at,
  };
}

@Injectable()
export class TenantService {
  constructor(
    private readonly db: DbService,
    private readonly quotas: QuotaService
  ) {}

  get(tenantId: string) {
    const tenant = this.db.get<TenantRow>("SELECT * FROM tenants WHERE id = ?", tenantId);
    const stats = {
      projects:
        this.db.get<{ total: number }>("SELECT COUNT(*) AS total FROM projects WHERE tenant_id = ?", tenantId)
          ?.total ?? 0,
      snippets:
        this.db.get<{ total: number }>("SELECT COUNT(*) AS total FROM snippets WHERE tenant_id = ?", tenantId)
          ?.total ?? 0,
      verifications:
        this.db.get<{ total: number }>(
          "SELECT COUNT(*) AS total FROM verifications WHERE tenant_id = ?",
          tenantId
        )?.total ?? 0,
      matches:
        this.db.get<{ total: number }>(
          "SELECT COUNT(*) AS total FROM verifications WHERE tenant_id = ? AND matched > 0",
          tenantId
        )?.total ?? 0,
    };
    const recentVerifications = this.db.all(
      "SELECT id, source, filename, candidates, matched, created_at FROM verifications WHERE tenant_id = ? ORDER BY id DESC LIMIT 8",
      tenantId
    );
    return {
      tenant: tenant ? { id: tenant.id, name: tenant.name, createdAt: tenant.created_at } : null,
      stats,
      recentVerifications,
    };
  }

  listApiKeys(tenantId: string) {
    const rows = this.db.all<ApiKeyRow>(
      "SELECT * FROM api_keys WHERE tenant_id = ? ORDER BY created_at DESC",
      tenantId
    );
    return rows.map((row) => ({
      id: row.id,
      label: row.label,
      hint: row.hint,
      createdAt: row.created_at,
      lastUsedAt: row.last_used_at,
      revokedAt: row.revoked_at,
    }));
  }

  createApiKey(tenantId: string, label: string): { plain: string; id: string } {
    const generated = newApiKey();
    const id = randomId();
    this.db.run(
      "INSERT INTO api_keys (id, tenant_id, label, key_hash, hint, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      id,
      tenantId,
      label,
      generated.hash,
      generated.hint,
      new Date().toISOString()
    );
    return { plain: generated.plain, id };
  }

  revokeApiKey(tenantId: string, id: string): void {
    this.db.run(
      "UPDATE api_keys SET revoked_at = ? WHERE id = ? AND tenant_id = ?",
      new Date().toISOString(),
      id,
      tenantId
    );
  }

  members(tenantId: string) {
    return this.db.all<{ id: string; email: string; role: string; created_at: string }>(
      "SELECT id, email, role, created_at FROM users WHERE tenant_id = ? ORDER BY created_at ASC",
      tenantId
    );
  }

  quotasFor(tenantId: string) {
    return this.quotas.snapshot(tenantId);
  }

  updateQuotas(tenantId: string, patch: Record<string, unknown>) {
    const limits = this.quotas.update(tenantId, patch);
    return { limits, usage: this.quotas.usage(tenantId) };
  }

  invitations(tenantId: string) {
    return this.db
      .all<InvitationRow>(
        "SELECT * FROM invitations WHERE tenant_id = ? ORDER BY created_at DESC",
        tenantId
      )
      .map(publicInvitation);
  }

  /**
   * Invitations are stored as a hash. The plain token is returned once and
   * handed to the invitee; it cannot be recovered afterwards.
   */
  invite(tenantId: string, body: Record<string, unknown>, actor: string) {
    const email = requireEmail(body.email);
    const role = requireOneOf(body.role ?? "member", "role", INVITE_ROLES);

    const member = this.db.get<{ id: string }>("SELECT id FROM users WHERE email = ?", email);
    if (member) {
      throw new ConflictException("That email already belongs to a member of this workspace");
    }

    const now = new Date();
    const pending = this.db.get<{ id: string }>(
      "SELECT id FROM invitations WHERE tenant_id = ? AND email = ? AND status = 'pending' AND expires_at > ?",
      tenantId,
      email,
      now.toISOString()
    );
    if (pending) {
      throw new ConflictException("An invitation is already pending for that email");
    }

    const outstanding =
      this.db.get<{ total: number }>(
        "SELECT COUNT(*) AS total FROM invitations WHERE tenant_id = ? AND status = 'pending' AND expires_at > ?",
        tenantId,
        now.toISOString()
      )?.total ?? 0;
    this.quotas.assert(tenantId, "members", outstanding);

    const token = randomToken(24);
    const row: InvitationRow = {
      id: randomId(),
      tenant_id: tenantId,
      email,
      role,
      token_hash: sha256Hex(token),
      status: "pending",
      invited_by: actor,
      created_at: now.toISOString(),
      expires_at: new Date(now.getTime() + INVITE_TTL_MS).toISOString(),
      accepted_at: null,
    };

    this.db.run(
      `INSERT INTO invitations
        (id, tenant_id, email, role, token_hash, status, invited_by, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      row.id,
      row.tenant_id,
      row.email,
      row.role,
      row.token_hash,
      row.status,
      row.invited_by,
      row.created_at,
      row.expires_at
    );

    return { invitation: publicInvitation(row), token };
  }

  revokeInvitation(tenantId: string, id: string): void {
    const row = this.db.get<InvitationRow>(
      "SELECT * FROM invitations WHERE id = ? AND tenant_id = ?",
      id,
      tenantId
    );
    if (!row) {
      throw new NotFoundException("Invitation not found");
    }
    if (row.status !== "pending") {
      throw new ConflictException("Only pending invitations can be revoked");
    }
    this.db.run("UPDATE invitations SET status = 'revoked' WHERE id = ?", id);
  }

  removeMember(tenantId: string, userId: string, actorId: string | null): void {
    const member = this.db.get<{ id: string; email: string; role: string }>(
      "SELECT id, email, role FROM users WHERE id = ? AND tenant_id = ?",
      userId,
      tenantId
    );
    if (!member) {
      throw new NotFoundException("Member not found");
    }
    if (actorId !== null && actorId === userId) {
      throw new ConflictException("You cannot remove your own account");
    }
    if (member.role === "owner") {
      const owners =
        this.db.get<{ total: number }>(
          "SELECT COUNT(*) AS total FROM users WHERE tenant_id = ? AND role = 'owner'",
          tenantId
        )?.total ?? 0;
      if (owners <= 1) {
        throw new ConflictException("A workspace needs at least one owner");
      }
    }
    this.db.run("DELETE FROM users WHERE id = ?", userId);
  }
}
