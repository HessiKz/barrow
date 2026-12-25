import { authHeaders } from '@/lib/server/proxy';
import { clientHeaders } from '@/app/api/_lib/forward';
import { NextResponse } from 'next/server';
import { SERVICE_UNAVAILABLE_FA } from '@/lib/i18n/user-error';

const API_URL = process.env.API_URL ?? 'http://localhost:8080';

export async function POST(request: Request) {
  const body = await request.json();
  try {
    // The session is forwarded: guardian consent is tied to the logged-in courier.
    const res = await fetch(`${API_URL}/api/otp/request`, {
      method: 'POST',
      headers: { ...(await authHeaders()), ...clientHeaders(request) },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ error: SERVICE_UNAVAILABLE_FA }, { status: 503 });
  }
}
