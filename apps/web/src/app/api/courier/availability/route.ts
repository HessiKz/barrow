import { forwardBody } from '@/app/api/_lib/forward';

export async function PUT(request: Request) {
  return forwardBody('/api/courier/availability', request);
}
