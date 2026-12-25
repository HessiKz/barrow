import { forward, forwardBody, seg } from '@/app/api/_lib/forward';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  return forward(`/api/orders/${seg(id)}/messages`);
}

export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  return forwardBody(`/api/orders/${seg(id)}/messages`, request);
}
