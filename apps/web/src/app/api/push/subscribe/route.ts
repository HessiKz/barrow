import { forwardBody } from '@/app/api/_lib/forward';

export async function POST(request: Request) {
  return forwardBody('/api/push/subscribe', request);
}

export async function DELETE(request: Request) {
  return forwardBody('/api/push/subscribe', request);
}
