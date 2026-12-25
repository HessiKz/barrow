import { proxyToApi, relayJson, unavailable } from '@/lib/server/proxy';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    return await relayJson(
      await proxyToApi(`/api/courier/vehicles/${encodeURIComponent(id)}/activate`, { method: 'POST' }),
    );
  } catch {
    return unavailable();
  }
}
