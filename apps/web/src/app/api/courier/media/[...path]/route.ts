import { cookies } from 'next/headers';

const API_URL = process.env.API_URL ?? 'http://localhost:8080';

export async function GET(
  _request: Request,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path } = await context.params;
  const store = await cookies();
  const token = store.get('session')?.value;
  const upstream = await fetch(`${API_URL}/api/courier/media/${path.map(encodeURIComponent).join('/')}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      'Content-Type': upstream.headers.get('Content-Type') ?? 'application/octet-stream',
      'Cache-Control': 'private, max-age=3600',
    },
  });
}
