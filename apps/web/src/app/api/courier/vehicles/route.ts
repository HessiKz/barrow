import { proxyToApi, relayJson, unavailable } from '@/lib/server/proxy';

export async function GET() {
  try {
    return await relayJson(await proxyToApi('/api/courier/vehicles'));
  } catch {
    return unavailable();
  }
}

export async function POST(request: Request) {
  try {
    return await relayJson(await proxyToApi('/api/courier/vehicles', { method: 'POST', body: await request.text() }));
  } catch {
    return unavailable();
  }
}
