import { proxyToApi, relayJson, unavailable } from '@/lib/server/proxy';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  try {
    return await relayJson(await proxyToApi(`/api/courier/vehicles/${encodeURIComponent(id)}`));
  } catch {
    return unavailable();
  }
}

export async function PUT(request: Request, { params }: Ctx) {
  const { id } = await params;
  try {
    return await relayJson(
      await proxyToApi(`/api/courier/vehicles/${encodeURIComponent(id)}`, { method: 'PUT', body: await request.text() }),
    );
  } catch {
    return unavailable();
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  try {
    return await relayJson(await proxyToApi(`/api/courier/vehicles/${encodeURIComponent(id)}`, { method: 'DELETE' }));
  } catch {
    return unavailable();
  }
}
