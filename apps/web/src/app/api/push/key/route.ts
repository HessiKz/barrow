import { forward } from '@/app/api/_lib/forward';

export const dynamic = 'force-dynamic';

export async function GET() {
  return forward('/api/push/key');
}
