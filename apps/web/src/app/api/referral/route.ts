import { forward, forwardBody } from '@/app/api/_lib/forward';

export async function GET() {
  return forward('/api/referral');
}

export async function POST(request: Request) {
  return forwardBody('/api/referral', request);
}
