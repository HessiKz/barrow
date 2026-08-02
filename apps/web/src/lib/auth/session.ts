import { jwtVerify } from 'jose';
import type { NextRequest } from 'next/server';

const secret = new TextEncoder().encode(process.env.JWT_SECRET ?? 'dev-secret-do-not-use-in-production');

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
    return null;
  }
}
