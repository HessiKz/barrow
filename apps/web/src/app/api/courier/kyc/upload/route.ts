import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';

const API_URL = process.env.API_URL ?? 'http://localhost:8080';

export async function POST(request: Request) {
  try {
    const store = await cookies();
    const token = store.get('session')?.value;
    const contentType = request.headers.get('content-type') ?? 'application/json';
    const body = await request.arrayBuffer();

    const res = await fetch(`${API_URL}/api/courier/kyc/upload`, {
      method: 'POST',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        'Content-Type': contentType,
      },
      body,
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ error: 'Service unavailable' }, { status: 503 });
  }
}
