import { NextResponse } from 'next/server';

const API_URL = process.env.API_URL ?? 'http://localhost:8080';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get('q');
  if (!q) return NextResponse.json({ error: 'query required' }, { status: 400 });
  try {
    const res = await fetch(`${API_URL}/api/maps/search?q=${encodeURIComponent(q)}`);
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ error: 'Service unavailable' }, { status: 503 });
  }
}
