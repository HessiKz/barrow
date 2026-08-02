import { proxyToApi } from '@/lib/server/proxy';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const res = await proxyToApi(`/api/tickets/${id}/messages`);
  return Response.json(await res.json(), { status: res.status });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await request.json();
  const res = await proxyToApi(`/api/tickets/${id}/messages`, { method: 'POST', body: JSON.stringify(body) });
  return Response.json(await res.json(), { status: res.status });
}
