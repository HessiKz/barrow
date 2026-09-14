import { cookies } from 'next/headers';
import { playbackResponseHeaders } from '@/lib/server/media-headers';

const API_URL = process.env.API_URL ?? 'http://localhost:8080';

async function proxyMedia(request: Request, path: string[], method: 'GET' | 'HEAD') {
  const store = await cookies();
  const token = store.get('session')?.value;
  const range = request.headers.get('range');
  const upstream = await fetch(`${API_URL}/api/courier/media/${path.map(encodeURIComponent).join('/')}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(range ? { Range: range } : {}),
    },
  });
  const filename = path[path.length - 1] ?? '';
  const headers = playbackResponseHeaders(upstream.headers, filename);
  if (method === 'HEAD') {
    return new Response(null, { status: upstream.status, headers });
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}

export async function GET(
  request: Request,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path } = await context.params;
  return proxyMedia(request, path, 'GET');
}

export async function HEAD(
  request: Request,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path } = await context.params;
  return proxyMedia(request, path, 'HEAD');
}
