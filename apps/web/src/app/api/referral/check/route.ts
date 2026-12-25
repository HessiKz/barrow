import { clientHeaders, forward } from '@/app/api/_lib/forward';

export async function GET(request: Request) {
  const qs = new URL(request.url).search;
  return forward(`/api/referral/check${qs}`, { headers: clientHeaders(request) });
}
