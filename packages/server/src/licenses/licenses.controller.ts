import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";

import {
  ADMIN_ROLES,
  AuthContext,
  ClientIp,
  CurrentAuth,
  Public,
  requireRole,
} from "../common/auth";
import { AuditService } from "../common/audit.service";
import { parseLimit, parseOffset } from "../common/validate";
import { ActivationsService } from "../activations/activations.service";
import { LicensesService } from "./licenses.service";

@Controller("licenses")
export class LicensesController {
  constructor(
    private readonly licenses: LicensesService,
    private readonly activations: ActivationsService,
    private readonly audit: AuditService
  ) {}

  @Get("public-key")
  publicKey() {
    return this.licenses.publicKey();
  }

  /** Public key set, retired keys included, for offline verifiers. */
  @Public()
  @Get("public-keys")
  publicKeys() {
    return { keys: this.licenses.publicKeys() };
  }

  /** Signed revocation snapshot that customers ship with their verifier. */
  @Get("status-list")
  statusList(@CurrentAuth() auth: AuthContext) {
    return this.licenses.statusList(auth.tenantId);
  }

  @Get()
  list(
    @CurrentAuth() auth: AuthContext,
    @Query("limit") limit?: string,
    @Query("offset") offset?: string,
    @Query("status") status?: string,
    @Query("projectId") projectId?: string
  ) {
    return this.licenses.list(auth.tenantId, {
      limit: parseLimit(limit, 20, 100),
      offset: parseOffset(offset),
      status: status && status.trim().length > 0 ? status.trim() : null,
      projectId: projectId && projectId.trim().length > 0 ? projectId.trim() : null,
    });
  }

  @Post()
  issue(
    @CurrentAuth() auth: AuthContext,
    @Body() body: Record<string, unknown>,
    @ClientIp() ip: string
  ) {
    requireRole(auth, ADMIN_ROLES);
    const created = this.licenses.issue(auth.tenantId, body, auth.actor);
    this.audit.record(auth.tenantId, auth.actor, "license.issued", `license:${created.record.lid}`, ip);
    return created;
  }

  /** Retires the active signing key and issues a replacement. */
  @Post("signing-key/rotate")
  rotateSigningKey(@CurrentAuth() auth: AuthContext, @ClientIp() ip: string) {
    requireRole(auth, ADMIN_ROLES);
    const result = this.licenses.rotateSigningKey();
    this.audit.record(
      auth.tenantId,
      auth.actor,
      "license.signing_key_rotated",
      `kid:${result.key.kid}`,
      ip
    );
    return result;
  }

  @Get(":id")
  get(@CurrentAuth() auth: AuthContext, @Param("id") id: string) {
    return this.licenses.get(auth.tenantId, id);
  }

  @Get(":id/activations")
  activationsForLicense(@CurrentAuth() auth: AuthContext, @Param("id") id: string) {
    return this.activations.listForLicense(auth.tenantId, id);
  }

  @Post(":id/revoke")
  revoke(@CurrentAuth() auth: AuthContext, @Param("id") id: string, @ClientIp() ip: string) {
    requireRole(auth, ADMIN_ROLES);
    const record = this.licenses.get(auth.tenantId, id);
    this.licenses.revoke(auth.tenantId, id);
    this.audit.record(auth.tenantId, auth.actor, "license.revoked", `license:${record.lid}`, ip);
    return { revoked: true };
  }
}
