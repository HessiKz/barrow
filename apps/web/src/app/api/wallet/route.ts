import { proxyToApi } from '@/lib/server/proxy';
export async function GET() {
  const res = await proxyToApi('/api/wallet');
  return Response.json(await res.json(), { status: res.status });
}
