import { proxyToApi } from '@/lib/server/proxy';

export async function POST(request: Request) {
  const res = await proxyToApi('/api/courier/location', {
    method: 'POST',
    body: await request.text(),
  });
  return Response.json(await res.json(), { status: res.status });
}
