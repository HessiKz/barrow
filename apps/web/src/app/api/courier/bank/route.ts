import { proxyToApi, relayJson, unavailable } from '@/lib/server/proxy';

export async function GET() {
  try {
    return await relayJson(await proxyToApi('/api/courier/bank'));
  } catch {
    return unavailable();
  }
}

export async function PUT(request: Request) {
  try {
    return await relayJson(await proxyToApi('/api/courier/bank', { method: 'PUT', body: await request.text() }));
  } catch {
    return unavailable();
  }
}
