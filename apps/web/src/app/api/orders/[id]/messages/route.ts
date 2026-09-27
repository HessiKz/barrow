import { proxyToApi, relayJson, unavailable } from '@/lib/server/proxy';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const res = await proxyToApi(`/api/orders/${id}/messages`);
    return relayJson(res);
  } catch {
    return unavailable();
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const body = await request.json();
    const res = await proxyToApi(`/api/orders/${id}/messages`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return relayJson(res);
  } catch {
    return unavailable();
  }
}
