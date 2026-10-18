import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { SignJWT, jwtVerify } from 'jose';
import { shouldPromoteSession } from '@/lib/auth/session-role';
import { SERVICE_UNAVAILABLE_FA } from '@/lib/i18n/user-error';
import { proxyToApi } from '@/lib/server/proxy';

const secret = new TextEncoder().encode(
  process.env.JWT_SECRET ?? 'dev-secret-do-not-use-in-production',
);

export async function GET() {
  try {
    const res = await proxyToApi('/api/auth/me');
    const data = await res.json();
    const response = NextResponse.json(data, { status: res.status });
    if (res.ok && data?.role === 'admin') {
      const token = (await cookies()).get('session')?.value;
      if (token) {
        try {
          const { payload } = await jwtVerify(token, secret);
          if (shouldPromoteSession(String(payload.role ?? ''), data.role) && payload.sub) {
            const next = await new SignJWT({
              sub: payload.sub,
              phone: payload.phone,
              role: 'admin',
            })
              .setProtectedHeader({ alg: 'HS256' })
              .setIssuedAt()
              .setExpirationTime('365d')
              .sign(secret);
            response.cookies.set('session', next, {
              httpOnly: true,
              sameSite: 'lax',
              secure: process.env.NODE_ENV === 'production',
              path: '/',
              maxAge: 60 * 60 * 24 * 365,
            });
          }
        } catch {
          /* keep the existing cookie */
        }
      }
    }
    return response;
  } catch {
    return NextResponse.json({ error: SERVICE_UNAVAILABLE_FA }, { status: 503 });
  }
}
