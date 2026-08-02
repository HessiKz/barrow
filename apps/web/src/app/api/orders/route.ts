import { proxyToApi } from '@/lib/server/proxy';

export async function GET() {
  const res = await proxyToApi('/api/orders');
  const data = await res.json();
  return Response.json(data, { status: res.status });
}

export async function POST(request: Request) {
  const body = await request.json();
  const res = await proxyToApi('/api/orders', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
