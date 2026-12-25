import { cookies } from 'next/headers';
import { playbackResponseHeaders } from '@/lib/server/media-headers';
import { unavailable } from '@/lib/server/proxy';

const API_URL = process.env.API_URL ?? 'http://localhost:8080';

export async function GET(request: Request) {
  const store = await cookies();
  const token = store.get('session')?.value;
  const range = request.headers.get('range');
  try {
    const upstream = await fetch(`${API_URL}/api/auth/avatar`, {
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(range ? { Range: range } : {}),
      },
    });
    if ((upstream.headers.get('content-type') || '').includes('application/json')) {
      return new Response(upstream.body, {
        status: upstream.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    const headers = playbackResponseHeaders(upstream.headers, 'avatar.jpg');
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch {
    return unavailable();
  }
}

export async function POST(request: Request) {
  const store = await cookies();
  const token = store.get('session')?.value;
  try {
    const body = await request.arrayBuffer();
    const upstream = await fetch(`${API_URL}/api/auth/avatar`, {
      method: 'POST',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        'Content-Type': request.headers.get('content-type') || 'application/octet-stream',
      },
      body,
    });
    const text = await upstream.text();
    return new Response(text, {
      status: upstream.status,
      headers: { 'Content-Type': upstream.headers.get('content-type') || 'application/json' },
    });
  } catch {
    return unavailable();
  }
}
