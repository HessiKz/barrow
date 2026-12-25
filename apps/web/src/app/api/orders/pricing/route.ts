import { forward, seg } from '@/app/api/_lib/forward';

export async function GET(request: Request) {
  const tier = new URL(request.url).searchParams.get('tier') ?? '';
  return forward(`/api/orders/pricing?tier=${seg(tier)}`);
}
