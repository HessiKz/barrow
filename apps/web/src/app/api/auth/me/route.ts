import { getSession } from '@/lib/auth/session';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export async function GET(request: NextRequest) {
  const session = await getSession(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return NextResponse.json({
    id: session.sub,
    phone: session.phone,
    role: session.role,
    fullName: (session as any).fullName ?? null,
  });
}
