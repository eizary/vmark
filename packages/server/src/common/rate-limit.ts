import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  SetMetadata,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";

import { config } from "../config";

export const RATE_LIMIT_KEY = "vmark:rate-limit";

export interface RateLimitOptions {
  /** Requests allowed inside one window. */
  limit: number;
  windowMs: number;
}

/** Marks a route with a per-address request budget. */
export const RateLimit = (options: RateLimitOptions) => SetMetadata(RATE_LIMIT_KEY, options);

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Small in-memory fixed window limiter for public endpoints such as login,
 * activation and heartbeat. A deployment behind several instances should move
 * the counters to a shared store.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly buckets = new Map<string, Bucket>();

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const options = this.reflector.getAllAndOverride<RateLimitOptions>(RATE_LIMIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!options) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const forwarded = request.headers["x-forwarded-for"];
    const ip =
      config.trustProxy && typeof forwarded === "string" && forwarded.length > 0
        ? forwarded.split(",")[0].trim()
        : ((request.ip as string) ?? "unknown");
    const key = `${context.getClass().name}:${context.getHandler().name}:${ip}`;
    const now = Date.now();

    const bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      this.prune(now);
      return true;
    }
    if (bucket.count >= options.limit) {
      throw new HttpException("Too many requests, please retry later", HttpStatus.TOO_MANY_REQUESTS);
    }
    bucket.count += 1;
    return true;
  }

  private prune(now: number): void {
    if (this.buckets.size < 5000) {
      return;
    }
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) {
        this.buckets.delete(key);
      }
    }
  }
}
