import { proxyToApi } from '@/lib/server/proxy';

export async function GET() {
  const res = await proxyToApi('/api/admin/live-locations');
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
