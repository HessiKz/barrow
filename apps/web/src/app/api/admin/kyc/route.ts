import { proxyToApi } from '@/lib/server/proxy';

export async function GET(request: Request) {
  const status = new URL(request.url).searchParams.get('status') ?? '';
  const res = await proxyToApi(`/api/admin/kyc?status=${encodeURIComponent(status)}`);
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
