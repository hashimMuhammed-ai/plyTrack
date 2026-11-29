import { createHmac, timingSafeEqual } from 'node:crypto';

export interface JwtPayload {
  sub: string;
  email: string;
  iat: number;
  exp: number;
}

const DEFAULT_EXPIRES_IN_SECONDS = 60 * 60 * 24 * 30; // 30 days

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLength = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLength), 'base64');
}

/** Signs an HS256 JWT with `sub`, `email`, `iat`, and `exp` claims. */
export function signJwt(
  claims: { sub: string; email: string },
  secret: string,
  expiresInSeconds = DEFAULT_EXPIRES_IN_SECONDS
): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: claims.sub,
      email: claims.email,
      iat: now,
      exp: now + expiresInSeconds,
    } satisfies JwtPayload)
  );

  const signingInput = `${header}.${payload}`;
  const signature = base64UrlEncode(
    createHmac('sha256', secret).update(signingInput).digest()
  );

  return `${signingInput}.${signature}`;
}

/** Verifies an HS256 JWT signature and expiration, returning the decoded payload. */
export function verifyJwt(token: string, secret: string): JwtPayload {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed JWT');
  }

  const [headerPart, payloadPart, signaturePart] = parts;
  const headerJson = JSON.parse(base64UrlDecode(headerPart).toString('utf8'));
  if (headerJson?.alg !== 'HS256' || headerJson?.typ !== 'JWT') {
    throw new Error('Unsupported JWT algorithm');
  }

  const signingInput = `${headerPart}.${payloadPart}`;
  const expectedSig = createHmac('sha256', secret)
    .update(signingInput)
    .digest();
  const actualSig = base64UrlDecode(signaturePart);

  if (
    expectedSig.length !== actualSig.length ||
    !timingSafeEqual(expectedSig, actualSig)
  ) {
    throw new Error('Invalid JWT signature');
  }

  const payload = JSON.parse(
    base64UrlDecode(payloadPart).toString('utf8')
  ) as JwtPayload;

  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= now) {
    throw new Error('JWT expired');
  }

  return payload;
}
