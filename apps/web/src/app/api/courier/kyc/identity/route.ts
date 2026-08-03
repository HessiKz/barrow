import { NextResponse } from 'next/server';
import { proxyToApi } from '@/lib/server/proxy';

export async function POST(request: Request) {
  try {
    const body = await request.text();
    const res = await proxyToApi('/api/courier/kyc/identity', {
      method: 'POST',
      body,
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ error: 'Service unavailable' }, { status: 503 });
  }
}
