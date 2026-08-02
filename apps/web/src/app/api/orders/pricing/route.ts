import { proxyToApi } from '@/lib/server/proxy';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const tier = searchParams.get('tier') ?? '';
  const res = await proxyToApi(`/api/orders/pricing?tier=${encodeURIComponent(tier)}`);
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
