import { Body, Controller, Get, Param, Post } from "@nestjs/common";

import { ADMIN_ROLES, AuthContext, ClientIp, CurrentAuth, Public, requireRole } from "../common/auth";
import { ReleasesService } from "./releases.service";

@Controller("projects/:projectId/releases")
export class ReleasesController {
  constructor(private readonly releases: ReleasesService) {}

  /** Update check for shipped clients, available without console access. */
  @Public()
  @Get("manifest")
  manifest(@Param("projectId") projectId: string) {
    return this.releases.manifest(projectId);
  }

  @Get()
  list(@CurrentAuth() auth: AuthContext, @Param("projectId") projectId: string) {
    return { items: this.releases.list(auth.tenantId, projectId) };
  }

  @Post()
  publish(
    @CurrentAuth() auth: AuthContext,
    @Param("projectId") projectId: string,
    @Body() body: Record<string, unknown>,
    @ClientIp() ip: string
  ) {
    requireRole(auth, ADMIN_ROLES);
    return this.releases.publish(auth.tenantId, projectId, body, auth.actor, ip);
  }
}
