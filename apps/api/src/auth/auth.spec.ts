import { IncomingMessage, ServerResponse } from 'node:http';
import { PassThrough } from 'node:stream';
import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { AppController } from '../app/app.controller';
import { AppService } from '../app/app.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { signJwt, verifyJwt } from './jwt.util';
import { hashPassword, verifyPassword } from './password.util';

interface DispatchResult {
  status: number;
  body: unknown;
}

/** Dispatches an HTTP request directly through Express without binding a TCP port. */
function dispatchRequest(
  app: INestApplication,
  options: {
    method: string;
    url: string;
    headers?: Record<string, string>;
    body?: unknown;
  }
): Promise<DispatchResult> {
  return new Promise((resolve, reject) => {
    const expressApp = app.getHttpAdapter().getInstance();
    const socket = new PassThrough();
    const req = new IncomingMessage(socket as never);
    req.method = options.method;
    req.url = options.url;

    const payload =
      options.body !== undefined ? JSON.stringify(options.body) : undefined;
    req.headers = {
      ...Object.fromEntries(
        Object.entries(options.headers ?? {}).map(([k, v]) => [
          k.toLowerCase(),
          v,
        ])
      ),
      ...(payload !== undefined
        ? {
            'content-type': 'application/json',
            'content-length': String(Buffer.byteLength(payload)),
          }
        : {}),
    };

    const res = new ServerResponse(req);
    const chunks: Buffer[] = [];
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    res.write = ((chunk: unknown, ...args: unknown[]) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      return (origWrite as (...a: unknown[]) => boolean)(chunk, ...args);
    }) as typeof res.write;

    res.end = ((chunk?: unknown, ...args: unknown[]) => {
      if (chunk && typeof chunk !== 'function') {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      const result = (origEnd as (...a: unknown[]) => ServerResponse)(
        chunk,
        ...args
      );
      const raw = Buffer.concat(chunks).toString('utf8');
      let parsed: unknown = raw;
      try {
        parsed = raw ? JSON.parse(raw) : undefined;
      } catch {
        // leave as raw string
      }
      resolve({ status: res.statusCode, body: parsed });
      return result;
    }) as typeof res.end;

    expressApp(req, res, (err: unknown) => {
      if (err) reject(err);
    });

    if (payload !== undefined) {
      req.push(payload);
    }
    req.push(null);
  });
}

describe('Auth', () => {
  const originalSecret = process.env['JWT_SECRET'];

  beforeAll(() => {
    process.env['JWT_SECRET'] = 'test-jwt-secret-for-unit-tests';
  });

  afterAll(() => {
    if (originalSecret === undefined) {
      delete process.env['JWT_SECRET'];
    } else {
      process.env['JWT_SECRET'] = originalSecret;
    }
  });

  describe('password.util', () => {
    it('hashes and verifies a password', () => {
      const hash = hashPassword('my-secret-pass');
      expect(hash).toMatch(/^scrypt\$[0-9a-f]+\$[0-9a-f]+$/);
      expect(verifyPassword('my-secret-pass', hash)).toBe(true);
      expect(verifyPassword('wrong-pass', hash)).toBe(false);
      expect(verifyPassword('my-secret-pass', 'invalid')).toBe(false);
    });
  });

  describe('jwt.util', () => {
    it('signs and verifies a valid token', () => {
      const token = signJwt(
        { sub: 'user-1', email: 'owner@example.com' },
        'secret',
        60
      );
      const payload = verifyJwt(token, 'secret');
      expect(payload.sub).toBe('user-1');
      expect(payload.email).toBe('owner@example.com');
    });

    it('rejects tampered or expired tokens', () => {
      const token = signJwt(
        { sub: 'user-1', email: 'owner@example.com' },
        'secret',
        60
      );
      expect(() => verifyJwt(token, 'wrong-secret')).toThrow();
      expect(() => verifyJwt(`${token}x`, 'secret')).toThrow();

      const expired = signJwt(
        { sub: 'user-1', email: 'owner@example.com' },
        'secret',
        -10
      );
      expect(() => verifyJwt(expired, 'secret')).toThrow('JWT expired');
    });
  });

  describe('HTTP endpoints & global JwtAuthGuard', () => {
    let app: INestApplication;
    const ownerPassword = 'change-me-password';
    const ownerHash = hashPassword(ownerPassword);

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        controllers: [AppController, AuthController],
        providers: [
          AppService,
          AuthService,
          {
            provide: PrismaService,
            useValue: {
              user: {
                findUnique: jest.fn(({ where }: { where: { email: string } }) =>
                  where.email === 'owner@example.com'
                    ? Promise.resolve({
                        id: 'owner-1',
                        email: 'owner@example.com',
                        passwordHash: ownerHash,
                      })
                    : Promise.resolve(null)
                ),
              },
            },
          },
          {
            provide: APP_GUARD,
            useClass: JwtAuthGuard,
          },
        ],
      }).compile();

      app = moduleRef.createNestApplication();
      await app.init();
    });

    afterAll(async () => {
      await app.close();
    });

    it('returns 401 on protected endpoint without a token', async () => {
      const res = await dispatchRequest(app, { method: 'GET', url: '/' });
      expect(res.status).toBe(401);
    });

    it('returns 401 on protected endpoint with an invalid token', async () => {
      const res = await dispatchRequest(app, {
        method: 'GET',
        url: '/',
        headers: { Authorization: 'Bearer not-a-valid-jwt' },
      });
      expect(res.status).toBe(401);
    });

    it('returns 401 for wrong credentials on POST /auth/login', async () => {
      const res = await dispatchRequest(app, {
        method: 'POST',
        url: '/auth/login',
        body: {
          email: 'owner@example.com',
          password: 'wrong-password',
        },
      });
      expect(res.status).toBe(401);
    });

    it('returns a JWT on POST /auth/login and allows access to protected endpoints', async () => {
      const loginRes = await dispatchRequest(app, {
        method: 'POST',
        url: '/auth/login',
        body: {
          email: 'Owner@Example.com',
          password: ownerPassword,
        },
      });
      expect(loginRes.status).toBe(200);
      const loginBody = loginRes.body as {
        accessToken: string;
        user: { id: string; email: string };
      };
      expect(loginBody.accessToken).toBeTruthy();
      expect(loginBody.user).toEqual({
        id: 'owner-1',
        email: 'owner@example.com',
      });

      const protectedRes = await dispatchRequest(app, {
        method: 'GET',
        url: '/',
        headers: { Authorization: `Bearer ${loginBody.accessToken}` },
      });
      expect(protectedRes.status).toBe(200);
    });
  });
});
