import { NextResponse } from 'next/server';
import { SERVICE_UNAVAILABLE_FA } from '@/lib/i18n/user-error';

const API_URL = process.env.API_URL ?? 'http://localhost:8080';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const originLat = searchParams.get('originLat');
  const originLng = searchParams.get('originLng');
  const destLat = searchParams.get('destLat');
  const destLng = searchParams.get('destLng');
  if (!originLat || !originLng || !destLat || !destLng) {
    return NextResponse.json({ error: 'missing params' }, { status: 400 });
  }
  try {
    const url = `${API_URL}/api/maps/direction?originLat=${originLat}&originLng=${originLng}&destLat=${destLat}&destLng=${destLng}`;
    const res = await fetch(url);
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ error: SERVICE_UNAVAILABLE_FA }, { status: 503 });
  }
}
