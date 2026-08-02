import { proxyToApi } from '@/lib/server/proxy';

export async function GET(request: Request) {
  const role = new URL(request.url).searchParams.get('role') ?? 'customer';
  const res = await proxyToApi(`/api/terms?role=${role}`);
  return Response.json(await res.json(), { status: res.status });
}

export async function POST(request: Request) {
  const body = await request.json();
  const res = await proxyToApi('/api/terms/accept', { method: 'POST', body: JSON.stringify(body) });
  return Response.json(await res.json(), { status: res.status });
}
