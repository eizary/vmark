import { Body, Controller, Delete, Get, Param, Patch, Post } from "@nestjs/common";

import { AuthContext, ClientIp, CurrentAuth } from "../common/auth";
import { ProjectsService } from "./projects.service";

@Controller("projects")
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Get()
  list(@CurrentAuth() auth: AuthContext) {
    return { projects: this.projects.list(auth.tenantId) };
  }

  @Post()
  create(
    @CurrentAuth() auth: AuthContext,
    @Body() body: Record<string, unknown>,
    @ClientIp() ip: string
  ) {
    return this.projects.create(auth.tenantId, body, auth.actor, ip);
  }

  @Get(":id")
  get(@CurrentAuth() auth: AuthContext, @Param("id") id: string) {
    return this.projects.get(auth.tenantId, id);
  }

  @Patch(":id")
  update(
    @CurrentAuth() auth: AuthContext,
    @Param("id") id: string,
    @Body() body: Record<string, unknown>,
    @ClientIp() ip: string
  ) {
    return this.projects.update(auth.tenantId, id, body, auth.actor, ip);
  }

  @Delete(":id")
  remove(@CurrentAuth() auth: AuthContext, @Param("id") id: string, @ClientIp() ip: string) {
    return this.projects.remove(auth.tenantId, id, auth.actor, ip);
  }
}
