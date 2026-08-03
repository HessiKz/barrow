import { NextResponse } from 'next/server';
import { SignJWT, jwtVerify } from 'jose';

const API_URL = process.env.API_URL ?? 'http://localhost:8080';
const secret = new TextEncoder().encode(
  process.env.JWT_SECRET ?? 'dev-secret-do-not-use-in-production'
);

export async function POST(request: Request) {
  const body = await request.json();
  try {
    const res = await fetch(`${API_URL}/api/otp/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const data = await res.json();
    if (!res.ok) {
      return NextResponse.json(data, { status: res.status });
    }

    let token = data.token as string;
    // Ensure courier-panel logins always get a courier-scoped session cookie,
    // even if the upstream API ignored the role field.
    if (body?.role === 'courier' && token) {
      try {
        const { payload } = await jwtVerify(token, secret);
        token = await new SignJWT({
          ...payload,
          role: 'courier',
        })
          .setProtectedHeader({ alg: 'HS256' })
          .setIssuedAt()
          .setExpirationTime('8h')
          .sign(secret);
        data.token = token;
        data.user = { ...(data.user ?? {}), role: 'courier', id: payload.sub, phone: payload.phone };
      } catch {
        /* keep upstream token */
      }
    }

    const response = NextResponse.json(data);
    response.cookies.set('session', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 8,
    });
    return response;
  } catch {
    return NextResponse.json({ error: 'Service unavailable' }, { status: 503 });
  }
}
