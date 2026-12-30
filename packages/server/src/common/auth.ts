import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";

import { DbService } from "../db";
import { config } from "../config";
import { sha256Hex, verifyJwt } from "./crypto";

export const IS_PUBLIC_KEY = "vmark:is-public";

/** Marks a route as reachable without credentials. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export interface AuthContext {
  tenantId: string;
  userId: string | null;
  role: string;
  actor: string;
  via: "jwt" | "api-key";
}

export const CurrentAuth = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthContext => {
    return context.switchToHttp().getRequest().auth;
  }
);

/** Roles allowed to manage workspace membership and limits. */
export const ADMIN_ROLES = ["owner", "admin"] as const;
export const OWNER_ROLE = ["owner"] as const;

/** Rejects the request unless the caller holds one of the listed roles. */
export function requireRole(auth: AuthContext, roles: readonly string[]): void {
  if (!roles.includes(auth.role)) {
    throw new ForbiddenException("Your role cannot perform this action");
  }
}

export const ClientIp = createParamDecorator((_data: unknown, context: ExecutionContext): string => {
  const request = context.switchToHttp().getRequest();
  const forwarded = request.headers["x-forwarded-for"];
  if (config.trustProxy && typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return (request.ip as string) ?? "unknown";
});

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly db: DbService
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const apiKeyHeader = request.headers["x-api-key"];

    if (typeof apiKeyHeader === "string" && apiKeyHeader.length > 0) {
      const record = this.db.get<{ id: string; tenant_id: string; label: string }>(
        "SELECT id, tenant_id, label FROM api_keys WHERE key_hash = ? AND revoked_at IS NULL",
        sha256Hex(apiKeyHeader.trim())
      );
      if (!record) {
        throw new UnauthorizedException("Invalid API key");
      }
      this.db.run("UPDATE api_keys SET last_used_at = ? WHERE id = ?", new Date().toISOString(), record.id);
      request.auth = {
        tenantId: record.tenant_id,
        userId: null,
        role: "api",
        actor: `api:${record.label}`,
        via: "api-key",
      } satisfies AuthContext;
      return true;
    }

    const authorization = request.headers["authorization"];
    if (typeof authorization === "string" && authorization.startsWith("Bearer ")) {
      const claims = verifyJwt<{
        tid: string;
        uid: string;
        role: string;
        email: string;
        typ: string;
        tv?: number;
      }>(authorization.slice(7).trim());
      if (!claims || claims.typ !== "access") {
        throw new UnauthorizedException("Invalid access token");
      }
      const user = this.db.get<{ token_version: number }>(
        "SELECT token_version FROM users WHERE id = ?",
        claims.uid
      );
      if (!user || (claims.tv ?? 0) !== user.token_version) {
        throw new UnauthorizedException("Session has expired. Sign in again.");
      }
      request.auth = {
        tenantId: claims.tid,
        userId: claims.uid,
        role: claims.role,
        actor: claims.email,
        via: "jwt",
      } satisfies AuthContext;
      return true;
    }

    throw new UnauthorizedException("Missing credentials");
  }
}
