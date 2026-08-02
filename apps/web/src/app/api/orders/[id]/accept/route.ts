import { proxyToApi } from '@/lib/server/proxy';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const res = await proxyToApi(`/api/orders/${id}/accept`, { method: 'POST' });
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
