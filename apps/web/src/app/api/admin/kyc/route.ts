import { forward } from '@/app/api/_lib/forward';
import { pendingWithUnfinished } from '@/lib/admin/kyc-queue';

export async function GET(request: Request) {
  const { search, searchParams } = new URL(request.url);
  const load = (query: string) => forward(`/api/admin/kyc${query}`);
  return searchParams.get('status') === 'pending' ? pendingWithUnfinished(load) : load(search);
}
