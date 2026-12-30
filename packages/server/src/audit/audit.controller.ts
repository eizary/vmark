import { BadRequestException, Body, Controller, Get, Post, Query } from "@nestjs/common";

import { ADMIN_ROLES, AuthContext, ClientIp, CurrentAuth, requireRole } from "../common/auth";
import { AuditService } from "../common/audit.service";
import { parseLimit, parseOffset } from "../common/validate";
import { config } from "../config";

const MAX_PURGE_DAYS = 3650;

@Controller("audit")
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  list(
    @CurrentAuth() auth: AuthContext,
    @Query("limit") limit?: string,
    @Query("offset") offset?: string,
    @Query("action") action?: string
  ) {
    return this.audit.list(auth.tenantId, {
      limit: parseLimit(limit, 50, 100),
      offset: parseOffset(offset),
      action: action && action.trim().length > 0 ? action.trim() : null,
    });
  }

  /** Removes entries past the retention window, or all of them with days=0. */
  @Post("purge")
  purge(
    @CurrentAuth() auth: AuthContext,
    @Body() body: Record<string, unknown>,
    @ClientIp() ip: string
  ) {
    requireRole(auth, ADMIN_ROLES);
    const raw = body.days;
    let days: number;
    if (raw === undefined || raw === null || raw === "") {
      days = config.auditRetentionDays;
    } else {
      const parsed = Number(raw);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > MAX_PURGE_DAYS) {
        throw new BadRequestException(`days must be an integer between 0 and ${MAX_PURGE_DAYS}`);
      }
      days = parsed;
    }
    const deleted = this.audit.purge(auth.tenantId, days, auth.actor, ip);
    return { deleted, days, retentionDays: config.auditRetentionDays };
  }
}
