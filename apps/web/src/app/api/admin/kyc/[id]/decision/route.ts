import { forwardBody, seg } from '@/app/api/_lib/forward';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return forwardBody(`/api/admin/kyc/${seg(id)}/decision`, request);
}
