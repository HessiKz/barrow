import { jwtVerify, decodeJwt } from 'jose';
import type { NextRequest } from 'next/server';

const rawSecret = process.env.JWT_SECRET;
const isProduction = process.env.NODE_ENV === 'production';
/** Dev-only fallback; production must reject sessions when the secret is unset. */
const secret = new TextEncoder().encode(rawSecret ?? 'dev-secret-do-not-use-in-production');
const secretMissing = !rawSecret;
if (secretMissing && isProduction) {
  console.error('[auth] JWT_SECRET is not set — rejecting all sessions');
}
const relaxed = process.env.JWT_RELAXED === '1' && !isProduction;

export interface SessionPayload {
  sub: string;
  phone: string;
  role: string;
  [key: string]: unknown;
}

export async function getSession(request: NextRequest): Promise<SessionPayload | null> {
  if (secretMissing && isProduction) return null;
  const cookie = request.cookies.get('session')?.value;
  if (!cookie) return null;
  try {
    const { payload } = await jwtVerify(cookie, secret);
    return payload as unknown as SessionPayload;
  } catch {
    if (!relaxed) return null;
    try {
      const payload = decodeJwt(cookie) as unknown as SessionPayload;
      if (!payload?.sub || !payload?.role) return null;
      // Reject clearly expired tokens even in relaxed mode.
      if (typeof payload.exp === 'number' && payload.exp * 1000 < Date.now()) return null;
      return payload;
    } catch {
      return null;
    }
  }
}
