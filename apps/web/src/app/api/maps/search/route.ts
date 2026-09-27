import { NextResponse } from 'next/server';
import { API_URL } from '@/lib/server/proxy';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get('q')?.trim();
  if (!q) return NextResponse.json({ error: 'query required' }, { status: 400 });
  const qs = new URLSearchParams({ q });
  const lat = searchParams.get('lat');
  const lng = searchParams.get('lng');
  if (lat && lng) {
    qs.set('lat', lat);
    qs.set('lng', lng);
  }
  try {
    const res = await fetch(`${API_URL}/api/maps/search?${qs.toString()}`);
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ error: 'Service unavailable' }, { status: 503 });
  }
}
