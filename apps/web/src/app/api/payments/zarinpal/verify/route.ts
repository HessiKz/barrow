import { proxyToApi } from '@/lib/server/proxy';
export async function GET(request: Request) {
  const url = new URL(request.url);
  const query = url.search;
  const res = await proxyToApi('/api/payments/zarinpal/verify' + query);
  return Response.json(await res.json(), { status: res.status });
}
