import { proxyToApi, relayJson, unavailable } from '@/lib/server/proxy';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const qs = new URLSearchParams();
  for (const key of ['lat', 'lng', 'radius']) {
    const v = searchParams.get(key);
    if (v) qs.set(key, v);
  }
  const suffix = qs.size ? `?${qs.toString()}` : '';
  try {
    return await relayJson(await proxyToApi(`/api/orders/available${suffix}`));
  } catch {
    return unavailable();
  }
}
