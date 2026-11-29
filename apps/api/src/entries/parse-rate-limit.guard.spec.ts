import { ExecutionContext, HttpException, HttpStatus } from '@nestjs/common';
import { ParseRateLimitGuard } from './parse-rate-limit.guard';

function createMockContext(userId?: string, ip = '127.0.0.1'): {
  context: ExecutionContext;
  headers: Record<string, string | number>;
} {
  const headers: Record<string, string | number> = {};
  const context = {
    switchToHttp: () => ({
      getRequest: () => ({
        user: userId ? { id: userId } : undefined,
        ip,
      }),
      getResponse: () => ({
        setHeader: (name: string, value: string | number) => {
          headers[name] = value;
        },
      }),
    }),
  } as unknown as ExecutionContext;

  return { context, headers };
}

describe('ParseRateLimitGuard', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('allows requests up to the configured limit and sets rate limit headers', () => {
    const guard = ParseRateLimitGuard.withLimits(60_000, 3);
    const { context, headers } = createMockContext('user-1');

    expect(guard.canActivate(context)).toBe(true);
    expect(headers['X-RateLimit-Limit']).toBe(3);
    expect(headers['X-RateLimit-Remaining']).toBe(2);

    expect(guard.canActivate(context)).toBe(true);
    expect(headers['X-RateLimit-Remaining']).toBe(1);

    expect(guard.canActivate(context)).toBe(true);
    expect(headers['X-RateLimit-Remaining']).toBe(0);
  });

  it('throws 429 Too Many Requests when limit is exceeded and resets after window', () => {
    let now = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);

    const guard = ParseRateLimitGuard.withLimits(10_000, 2);
    const { context, headers } = createMockContext('user-1');

    expect(guard.canActivate(context)).toBe(true);
    expect(guard.canActivate(context)).toBe(true);

    try {
      guard.canActivate(context);
      fail('Expected HttpException');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpException);
      expect((err as HttpException).getStatus()).toBe(
        HttpStatus.TOO_MANY_REQUESTS
      );
      expect(headers['Retry-After']).toBe(10);
    }

    now += 10_001;
    expect(guard.canActivate(context)).toBe(true);
  });

  it('tracks separate limits per user', () => {
    const guard = ParseRateLimitGuard.withLimits(60_000, 1);
    const user1 = createMockContext('user-1');
    const user2 = createMockContext('user-2');

    expect(guard.canActivate(user1.context)).toBe(true);
    expect(guard.canActivate(user2.context)).toBe(true);
    expect(() => guard.canActivate(user1.context)).toThrow(HttpException);
  });
});
