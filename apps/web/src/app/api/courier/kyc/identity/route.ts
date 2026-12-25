import { NextResponse } from 'next/server';
import { SERVICE_UNAVAILABLE_FA } from '@/lib/i18n/user-error';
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
    return NextResponse.json({ error: SERVICE_UNAVAILABLE_FA }, { status: 503 });
  }
}
