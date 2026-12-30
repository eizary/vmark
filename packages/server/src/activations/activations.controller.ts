import { Body, Controller, Delete, Param, Post } from "@nestjs/common";

import { ADMIN_ROLES, AuthContext, ClientIp, CurrentAuth, Public, requireRole } from "../common/auth";
import { RateLimit } from "../common/rate-limit";
import { AuditService } from "../common/audit.service";
import { ActivationsService } from "./activations.service";

const CLIENT_RATE_LIMIT = { limit: 120, windowMs: 60_000 };

@Controller("activations")
export class ActivationsController {
  constructor(
    private readonly activations: ActivationsService,
    private readonly audit: AuditService
  ) {}

  /** Client side activation: the signed license is the credential. */
  @Public()
  @RateLimit(CLIENT_RATE_LIMIT)
  @Post()
  activate(@Body() body: Record<string, unknown>, @ClientIp() ip: string) {
    const { tenantId, ...view } = this.activations.activate(body, ip);
    this.audit.record(tenantId, "client", "activation.created", `license:${view.lid}`, ip);
    return view;
  }

  @Public()
  @RateLimit(CLIENT_RATE_LIMIT)
  @Post("heartbeat")
  heartbeat(@Body() body: Record<string, unknown>, @ClientIp() ip: string) {
    const { tenantId, ...view } = this.activations.heartbeat(body, ip);
    return view;
  }

  @Public()
  @RateLimit(CLIENT_RATE_LIMIT)
  @Post("release")
  release(@Body() body: Record<string, unknown>, @ClientIp() ip: string) {
    const { tenantId, ...view } = this.activations.release(body);
    this.audit.record(tenantId, "client", "activation.released", `license:${view.lid}`, ip);
    return view;
  }

  /** Administrators can free a seat that a lost machine still holds. */
  @Delete(":id")
  forceRelease(@CurrentAuth() auth: AuthContext, @Param("id") id: string, @ClientIp() ip: string) {
    requireRole(auth, ADMIN_ROLES);
    const result = this.activations.forceRelease(auth.tenantId, id);
    this.audit.record(auth.tenantId, auth.actor, "activation.released", `license:${result.lid}`, ip);
    return { released: result.released };
  }
}
