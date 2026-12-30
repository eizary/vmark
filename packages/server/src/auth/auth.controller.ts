import { Body, Controller, ForbiddenException, Get, Post } from "@nestjs/common";

import { ADMIN_ROLES, AuthContext, ClientIp, CurrentAuth, Public, requireRole } from "../common/auth";
import { RateLimit } from "../common/rate-limit";
import { AuthService } from "./auth.service";

const AUTH_RATE_LIMIT = { limit: 20, windowMs: 60_000 };

@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @RateLimit(AUTH_RATE_LIMIT)
  @Post("register")
  register(@Body() body: Record<string, unknown>, @ClientIp() ip: string) {
    return this.auth.register(body, ip);
  }

  @Public()
  @RateLimit(AUTH_RATE_LIMIT)
  @Post("login")
  login(@Body() body: Record<string, unknown>, @ClientIp() ip: string) {
    return this.auth.login(body, ip);
  }

  @Public()
  @Post("refresh")
  refresh(@Body() body: Record<string, unknown>) {
    return this.auth.refresh(body);
  }

  @Public()
  @RateLimit(AUTH_RATE_LIMIT)
  @Post("accept-invitation")
  acceptInvitation(@Body() body: Record<string, unknown>, @ClientIp() ip: string) {
    return this.auth.acceptInvitation(body, ip);
  }

  @Public()
  @RateLimit(AUTH_RATE_LIMIT)
  @Post("reset-password")
  resetPassword(@Body() body: Record<string, unknown>, @ClientIp() ip: string) {
    return this.auth.resetPassword(body, ip);
  }

  @Post("change-password")
  changePassword(
    @CurrentAuth() auth: AuthContext,
    @Body() body: Record<string, unknown>,
    @ClientIp() ip: string
  ) {
    if (auth.via !== "jwt" || !auth.userId) {
      throw new ForbiddenException("This action requires a user session");
    }
    return this.auth.changePassword(auth.tenantId, auth.userId, body, auth.actor, ip);
  }

  @Post("password-resets")
  createPasswordReset(
    @CurrentAuth() auth: AuthContext,
    @Body() body: Record<string, unknown>,
    @ClientIp() ip: string
  ) {
    requireRole(auth, ADMIN_ROLES);
    return this.auth.createPasswordReset(auth.tenantId, auth.userId, auth.role, body, auth.actor, ip);
  }

  @Get("me")
  me(@CurrentAuth() auth: AuthContext) {
    return this.auth.me(auth.userId);
  }
}
