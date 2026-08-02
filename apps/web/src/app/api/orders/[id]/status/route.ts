import { proxyToApi } from '@/lib/server/proxy';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await request.json();
  const res = await proxyToApi(`/api/orders/${id}/status`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
