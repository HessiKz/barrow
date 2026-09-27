import { proxyBinaryToApi, relayJson, unavailable } from '@/lib/server/proxy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    return await relayJson(await proxyBinaryToApi(`/api/courier/vehicles/${encodeURIComponent(id)}/photos`, request));
  } catch {
    return unavailable();
  }
}
