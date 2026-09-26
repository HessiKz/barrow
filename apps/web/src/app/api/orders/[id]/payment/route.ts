import { proxyToApi } from '@/lib/server/proxy';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await request.json();
  const res = await proxyToApi(`/api/orders/${id}/payment`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return Response.json(await res.json(), { status: res.status });
}
