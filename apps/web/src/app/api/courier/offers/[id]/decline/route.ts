import { forward, seg } from '@/app/api/_lib/forward';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return forward(`/api/courier/offers/${seg(id)}/decline`, { method: 'POST' });
}
