import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const DEFAULT_WINDOW_MS = 60_000;
const DEFAULT_MAX_REQUESTS = 20;

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

@Injectable()
export class ParseRateLimitGuard implements CanActivate {
  private readonly buckets = new Map<string, RateLimitBucket>();

  private windowMs: number;
  private maxRequests: number;

  constructor() {
    this.windowMs = parsePositiveInt(
      process.env.PARSE_RATE_LIMIT_WINDOW_MS,
      DEFAULT_WINDOW_MS
    );
    this.maxRequests = parsePositiveInt(
      process.env.PARSE_RATE_LIMIT_MAX,
      DEFAULT_MAX_REQUESTS
    );
  }

  static withLimits(windowMs: number, maxRequests: number): ParseRateLimitGuard {
    const guard = new ParseRateLimitGuard();
    guard.windowMs = windowMs;
    guard.maxRequests = maxRequests;
    return guard;
  }

  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const req = http.getRequest<{
      user?: { id?: string; sub?: string };
      ip?: string;
    }>();
    const res = http.getResponse<{
      setHeader?: (name: string, value: string | number) => void;
    }>();

    const key =
      req?.user?.id ?? req?.user?.sub ?? req?.ip ?? 'anonymous';
    const now = Date.now();

    let bucket = this.buckets.get(key);
    if (!bucket || now >= bucket.resetAt) {
      bucket = { count: 0, resetAt: now + this.windowMs };
      this.buckets.set(key, bucket);
    }

    if (bucket.count >= this.maxRequests) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((bucket.resetAt - now) / 1000)
      );
      res?.setHeader?.('Retry-After', retryAfterSeconds);
      res?.setHeader?.('X-RateLimit-Limit', this.maxRequests);
      res?.setHeader?.('X-RateLimit-Remaining', 0);

      throw new HttpException(
        `Too many parse requests. Please wait ${retryAfterSeconds}s and try again.`,
        HttpStatus.TOO_MANY_REQUESTS
      );
    }

    bucket.count += 1;
    res?.setHeader?.('X-RateLimit-Limit', this.maxRequests);
    res?.setHeader?.(
      'X-RateLimit-Remaining',
      Math.max(0, this.maxRequests - bucket.count)
    );

    // Opportunistically prune expired buckets so memory stays bounded.
    if (this.buckets.size > 1000) {
      for (const [k, b] of this.buckets.entries()) {
        if (now >= b.resetAt) {
          this.buckets.delete(k);
        }
      }
    }

    return true;
  }
}
