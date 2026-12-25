import { forward, forwardBody, seg } from '@/app/api/_lib/forward';

export async function GET(request: Request) {
  const role = new URL(request.url).searchParams.get('role') ?? 'customer';
  return forward(`/api/terms?role=${seg(role)}`);
}

export async function POST(request: Request) {
  return forwardBody('/api/terms/accept', request);
}
