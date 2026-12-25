import { forwardBody } from '@/app/api/_lib/forward';

export async function POST(request: Request) {
  return forwardBody('/api/terms/accept', request);
}
