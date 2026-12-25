import { proxyToApi, relayJson, unavailable } from '@/lib/server/proxy';

export async function POST(request: Request) {
  try {
    return await relayJson(await proxyToApi('/api/courier/payout', { method: 'POST', body: await request.text() }));
  } catch {
    return unavailable();
  }
}
