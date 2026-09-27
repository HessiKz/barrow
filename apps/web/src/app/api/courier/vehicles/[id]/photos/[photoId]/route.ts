import { proxyToApi, relayJson, unavailable } from '@/lib/server/proxy';

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string; photoId: string }> }) {
  const { id, photoId } = await params;
  try {
    return await relayJson(
      await proxyToApi(
        `/api/courier/vehicles/${encodeURIComponent(id)}/photos/${encodeURIComponent(photoId)}`,
        { method: 'DELETE' },
      ),
    );
  } catch {
    return unavailable();
  }
}
