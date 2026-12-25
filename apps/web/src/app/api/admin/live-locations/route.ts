import { forward } from '@/app/api/_lib/forward';

export async function GET() {
  return forward('/api/admin/live-locations');
}
