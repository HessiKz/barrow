import { clientHeaders, forward } from '@/app/api/_lib/forward';

export async function GET(request: Request) {
  const qs = new URL(request.url).search;
  return forward('/api/payments/zarinpal/verify' + qs, { headers: clientHeaders(request) });
}
