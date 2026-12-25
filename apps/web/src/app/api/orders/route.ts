import { forward, forwardBody } from '@/app/api/_lib/forward';

export async function GET() {
  return forward('/api/orders');
}

export async function POST(request: Request) {
  return forwardBody('/api/orders', request);
}
