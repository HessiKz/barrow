import { proxyToApi } from '@/lib/server/proxy';

export async function GET() {
  const res = await proxyToApi('/api/referral');
  return Response.json(await res.json(), { status: res.status });
}

export async function POST(request: Request) {
  const body = await request.json();
  const res = await proxyToApi('/api/referral', { method: 'POST', body: JSON.stringify(body) });
  return Response.json(await res.json(), { status: res.status });
}
