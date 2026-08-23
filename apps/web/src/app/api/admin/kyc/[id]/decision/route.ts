import { proxyToApi } from '@/lib/server/proxy';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = await request.json();
  const res = await proxyToApi(`/api/admin/kyc/${id}/decision`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
