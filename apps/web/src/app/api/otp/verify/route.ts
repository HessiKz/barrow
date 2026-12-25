import { authHeaders } from '@/lib/server/proxy';
import { clientHeaders } from '@/app/api/_lib/forward';
import { NextResponse } from 'next/server';
import { SERVICE_UNAVAILABLE_FA } from '@/lib/i18n/user-error';
import { SignJWT, jwtVerify, decodeJwt } from 'jose';
import { sessionRoleForLogin } from '@/lib/auth/session-role';

const API_URL = process.env.API_URL ?? 'http://localhost:8080';
const secret = new TextEncoder().encode(
  process.env.JWT_SECRET ?? '',
);

export async function POST(request: Request) {
  const body = await request.json();
  try {
    // The session is forwarded: guardian consent is tied to the logged-in courier.
    const res = await fetch(`${API_URL}/api/otp/verify`, {
      method: 'POST',
      headers: { ...(await authHeaders()), ...clientHeaders(request) },
      body: JSON.stringify(body),
    });

    const data = await res.json();
    if (!res.ok) {
      return NextResponse.json(data, { status: res.status });
    }

    let token = data.token as string;

    // Prefer keeping the upstream API token so /api/* proxies keep working.
    // Only re-issue when we can verify with the same secret (normal deploy).
    if (token && body?.role === 'courier') {
      try {
        const { payload } = await jwtVerify(token, secret);
        const role = sessionRoleForLogin(body?.role, String(payload.role ?? ''));
        if (role !== payload.role) {
          token = await new SignJWT({ ...payload, role })
            .setProtectedHeader({ alg: 'HS256' })
            .setIssuedAt()
            .setExpirationTime('365d')
            .sign(secret);
          data.token = token;
        }
      } catch {
        // Different secrets (hot live process): trust upstream claims as-is.
        try {
          const claims = decodeJwt(token) as Record<string, unknown>;
          data.user = {
            ...(data.user ?? {}),
            id: claims.sub,
            phone: claims.phone,
            role: body.role || claims.role,
          };
        } catch {
          /* ignore */
        }
      }
    }

    const response = NextResponse.json(data);
    // Guardian consent returns no token and must leave the courier's session alone.
    if (!token) return response;
    response.cookies.set('session', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 365,
    });
    return response;
  } catch {
    return NextResponse.json({ error: SERVICE_UNAVAILABLE_FA }, { status: 503 });
  }
}
