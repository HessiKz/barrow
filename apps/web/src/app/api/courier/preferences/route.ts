import { proxyToApi, relayJson, unavailable } from '@/lib/server/proxy';

export async function GET() {
  try {
    return await relayJson(await proxyToApi('/api/courier/preferences'));
  } catch {
    return unavailable();
  }
}

export async function PUT(request: Request) {
  try {
    return await relayJson(await proxyToApi('/api/courier/preferences', { method: 'PUT', body: await request.text() }));
  } catch {
    return unavailable();
  }
}
