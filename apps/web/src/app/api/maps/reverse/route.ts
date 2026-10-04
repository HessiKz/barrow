import { NextResponse } from 'next/server';
import { SERVICE_UNAVAILABLE_FA } from '@/lib/i18n/user-error';
import { API_URL } from '@/lib/server/proxy';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const lat = searchParams.get('lat');
  const lng = searchParams.get('lng');
  if (!lat || !lng) return NextResponse.json({ error: 'lat and lng required' }, { status: 400 });
  try {
    const qs = new URLSearchParams({ lat, lng });
    const res = await fetch(`${API_URL}/api/maps/reverse?${qs.toString()}`);
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ error: SERVICE_UNAVAILABLE_FA }, { status: 503 });
  }
}
