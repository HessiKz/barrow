import { proxyToApi } from '@/lib/server/proxy';
export async function GET() {
  const res = await proxyToApi('/api/notifications');
  return Response.json(await res.json(), { status: res.status });
}
