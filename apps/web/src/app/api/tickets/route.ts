import { forward, forwardBody } from '@/app/api/_lib/forward';

export async function GET() {
  return forward('/api/tickets');
}

export async function POST(request: Request) {
  return forwardBody('/api/tickets', request);
}
