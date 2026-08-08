import { proxyToApi } from '@/lib/server/proxy';

export async function PUT(request: Request) {
  const res = await proxyToApi('/api/courier/availability', {
    method: 'PUT',
    body: await request.text(),
  });
  return Response.json(await res.json(), { status: res.status });
}
