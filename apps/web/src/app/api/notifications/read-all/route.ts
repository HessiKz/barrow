import { forward } from '@/app/api/_lib/forward';

export async function POST() {
  return forward('/api/notifications/read-all', { method: 'POST' });
}
