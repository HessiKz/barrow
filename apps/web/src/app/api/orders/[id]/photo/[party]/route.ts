import { cookies } from 'next/headers';
import { playbackResponseHeaders } from '@/lib/server/media-headers';

const API_URL = process.env.API_URL ?? 'http://localhost:8080';

async function proxyPhoto(request: Request, id: string, party: string, method: 'GET' | 'HEAD') {
  const store = await cookies();
  const token = store.get('session')?.value;
  const range = request.headers.get('range');
  const upstream = await fetch(`${API_URL}/api/orders/${encodeURIComponent(id)}/photo/${encodeURIComponent(party)}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(range ? { Range: range } : {}),
    },
  });
  const headers = playbackResponseHeaders(upstream.headers, `${party}.jpg`);
  if (method === 'HEAD') {
    return new Response(null, { status: upstream.status, headers });
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string; party: string }> },
) {
  const { id, party } = await context.params;
  return proxyPhoto(request, id, party, 'GET');
}

export async function HEAD(
  request: Request,
  context: { params: Promise<{ id: string; party: string }> },
) {
  const { id, party } = await context.params;
  return proxyPhoto(request, id, party, 'HEAD');
}
