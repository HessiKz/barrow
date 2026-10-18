import { proxyToApi } from '@/lib/server/proxy';

export async function GET(request: Request) {
  const qs = new URL(request.url).search;
  const res = await proxyToApi(`/api/referral/check${qs}`);
  return Response.json(await res.json(), { status: res.status });
}
