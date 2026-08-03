import { NextResponse } from 'next/server';
import { proxyToApi } from '@/lib/server/proxy';

export async function GET() {
  try {
    const res = await proxyToApi('/api/courier/profile');
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ error: 'Service unavailable' }, { status: 503 });
  }
}
