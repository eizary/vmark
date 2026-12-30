import { Body, Controller, Get, Param, Post } from "@nestjs/common";

import { AuthContext, ClientIp, CurrentAuth } from "../common/auth";
import { SnippetsService } from "./snippets.service";

@Controller()
export class SnippetsController {
  constructor(private readonly snippets: SnippetsService) {}

  @Get("projects/:projectId/snippets")
  list(@CurrentAuth() auth: AuthContext, @Param("projectId") projectId: string) {
    return { snippets: this.snippets.list(auth.tenantId, projectId) };
  }

  @Post("projects/:projectId/snippets")
  issue(
    @CurrentAuth() auth: AuthContext,
    @Param("projectId") projectId: string,
    @Body() body: Record<string, unknown>,
    @ClientIp() ip: string
  ) {
    return this.snippets.issue(auth.tenantId, projectId, body, auth.actor, ip);
  }

  @Get("snippets/:serial")
  get(@CurrentAuth() auth: AuthContext, @Param("serial") serial: string) {
    return this.snippets.get(auth.tenantId, Number(serial));
  }

  @Post("snippets/:serial/revoke")
  revoke(@CurrentAuth() auth: AuthContext, @Param("serial") serial: string, @ClientIp() ip: string) {
    return this.snippets.revoke(auth.tenantId, Number(serial), auth.actor, ip);
  }
}
