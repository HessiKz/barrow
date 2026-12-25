import { forward } from '@/app/api/_lib/forward';

export async function GET(request: Request) {
  return forward(`/api/notifications${new URL(request.url).search}`);
}
