import { forward, seg } from '@/app/api/_lib/forward';

export async function POST(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return forward(`/api/notifications/${seg(id)}/read`, { method: 'POST' });
}
