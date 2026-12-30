import { Body, Controller, Get, Param, Post } from "@nestjs/common";

import { AuthContext, ClientIp, CurrentAuth } from "../common/auth";
import { AuditService } from "../common/audit.service";
import { requireString } from "../common/validate";
import { KeysService } from "./keys.service";

@Controller("keys")
export class KeysController {
  constructor(
    private readonly keys: KeysService,
    private readonly audit: AuditService
  ) {}

  @Get()
  list(@CurrentAuth() auth: AuthContext) {
    return { keys: this.keys.list(auth.tenantId) };
  }

  @Post()
  create(
    @CurrentAuth() auth: AuthContext,
    @Body() body: Record<string, unknown>,
    @ClientIp() ip: string
  ) {
    const label = requireString(body.label ?? "Verification key", "label", 80);
    const created = this.keys.create(auth.tenantId, label);
    this.audit.record(auth.tenantId, auth.actor, "key.created", `key:${created.row.id}`, ip);
    return {
      key: created.plaintext,
      record: {
        id: created.row.id,
        label: created.row.label,
        hint: created.row.key_hint,
        status: created.row.status,
        createdAt: created.row.created_at,
      },
    };
  }

  @Post(":id/retire")
  retire(@CurrentAuth() auth: AuthContext, @Param("id") id: string, @ClientIp() ip: string) {
    this.keys.retire(auth.tenantId, id);
    this.audit.record(auth.tenantId, auth.actor, "key.retired", `key:${id}`, ip);
    return { retired: true };
  }
}
