import { NextResponse } from 'next/server';
import { proxyBinaryToApi } from '@/lib/server/proxy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const res = await proxyBinaryToApi('/api/courier/kyc/guardian-letter', request);
    const data = await res.json().catch(() => ({ error: 'پاسخ سرور خوانده نشد.' }));
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ error: 'ارتباط با سرور برقرار نشد. کمی بعد دوباره تلاش کنید.' }, { status: 503 });
  }
}
