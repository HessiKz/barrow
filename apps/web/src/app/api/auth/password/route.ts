import { NextResponse } from 'next/server';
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
    return NextResponse.json({ error: 'Service unavailable' }, { status: 503 });
  }
}
