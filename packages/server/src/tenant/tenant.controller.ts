import { Body, Controller, Delete, Get, Param, Post, Put } from "@nestjs/common";

import { ADMIN_ROLES, AuthContext, ClientIp, CurrentAuth, OWNER_ROLE, requireRole } from "../common/auth";
import { AuditService } from "../common/audit.service";
import { requireString } from "../common/validate";
import { TenantService } from "./tenant.service";

@Controller("tenant")
export class TenantController {
  constructor(
    private readonly tenants: TenantService,
    private readonly audit: AuditService
  ) {}

  @Get()
  overview(@CurrentAuth() auth: AuthContext) {
    return this.tenants.get(auth.tenantId);
  }

  @Get("members")
  members(@CurrentAuth() auth: AuthContext) {
    return { members: this.tenants.members(auth.tenantId) };
  }

  @Get("quotas")
  quotas(@CurrentAuth() auth: AuthContext) {
    return this.tenants.quotasFor(auth.tenantId);
  }

  @Put("quotas")
  updateQuotas(
    @CurrentAuth() auth: AuthContext,
    @Body() body: Record<string, unknown>,
    @ClientIp() ip: string
  ) {
    requireRole(auth, OWNER_ROLE);
    const snapshot = this.tenants.updateQuotas(auth.tenantId, body);
    this.audit.record(auth.tenantId, auth.actor, "quota.updated", `tenant:${auth.tenantId}`, ip);
    return snapshot;
  }

  @Get("invitations")
  invitations(@CurrentAuth() auth: AuthContext) {
    requireRole(auth, ADMIN_ROLES);
    return { items: this.tenants.invitations(auth.tenantId) };
  }

  @Post("invitations")
  invite(
    @CurrentAuth() auth: AuthContext,
    @Body() body: Record<string, unknown>,
    @ClientIp() ip: string
  ) {
    requireRole(auth, ADMIN_ROLES);
    const created = this.tenants.invite(auth.tenantId, body, auth.actor);
    this.audit.record(
      auth.tenantId,
      auth.actor,
      "invitation.created",
      `invitation:${created.invitation.email}`,
      ip
    );
    return created;
  }

  @Delete("invitations/:id")
  revokeInvitation(@CurrentAuth() auth: AuthContext, @Param("id") id: string, @ClientIp() ip: string) {
    requireRole(auth, ADMIN_ROLES);
    this.tenants.revokeInvitation(auth.tenantId, id);
    this.audit.record(auth.tenantId, auth.actor, "invitation.revoked", `invitation:${id}`, ip);
    return { revoked: true };
  }

  @Delete("members/:id")
  removeMember(@CurrentAuth() auth: AuthContext, @Param("id") id: string, @ClientIp() ip: string) {
    requireRole(auth, OWNER_ROLE);
    this.tenants.removeMember(auth.tenantId, id, auth.userId);
    this.audit.record(auth.tenantId, auth.actor, "member.removed", `member:${id}`, ip);
    return { removed: true };
  }

  @Get("api-keys")
  listApiKeys(@CurrentAuth() auth: AuthContext) {
    return { apiKeys: this.tenants.listApiKeys(auth.tenantId) };
  }

  @Post("api-keys")
  createApiKey(
    @CurrentAuth() auth: AuthContext,
    @Body() body: Record<string, unknown>,
    @ClientIp() ip: string
  ) {
    const label = requireString(body.label ?? "Automation key", "label", 80);
    const created = this.tenants.createApiKey(auth.tenantId, label);
    this.audit.record(auth.tenantId, auth.actor, "api-key.created", `api-key:${created.id}`, ip);
    return { apiKey: created.plain, id: created.id };
  }

  @Delete("api-keys/:id")
  revokeApiKey(@CurrentAuth() auth: AuthContext, @Param("id") id: string, @ClientIp() ip: string) {
    this.tenants.revokeApiKey(auth.tenantId, id);
    this.audit.record(auth.tenantId, auth.actor, "api-key.revoked", `api-key:${id}`, ip);
    return { revoked: true };
  }
}
