import { NextResponse } from 'next/server';
import { SERVICE_UNAVAILABLE_FA } from '@/lib/i18n/user-error';
import { proxyToApi } from '@/lib/server/proxy';

export async function PUT(request: Request) {
  try {
    const body = await request.json();
    const res = await proxyToApi('/api/auth/password', {
      method: 'PUT',
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({ ok: true }));
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ error: SERVICE_UNAVAILABLE_FA }, { status: 503 });
  }
}
