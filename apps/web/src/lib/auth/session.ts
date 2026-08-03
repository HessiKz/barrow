import { jwtVerify, decodeJwt } from 'jose';
import type { NextRequest } from 'next/server';

const secret = new TextEncoder().encode(process.env.JWT_SECRET ?? 'dev-secret-do-not-use-in-production');
const relaxed = process.env.JWT_RELAXED === '1';

export interface SessionPayload {
  sub: string;
  phone: string;
  role: string;
  [key: string]: unknown;
}

export async function getSession(request: NextRequest): Promise<SessionPayload | null> {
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
