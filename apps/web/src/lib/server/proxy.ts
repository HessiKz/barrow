import { cookies } from 'next/headers';

const API_URL = process.env.API_URL ?? 'http://localhost:8080';

export async function authHeaders(): Promise<HeadersInit> {
  const store = await cookies();
  const token = store.get('session')?.value;
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) h['Authorization'] = `Bearer ${token}`;
  return h;
}

export async function proxyToApi(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = await authHeaders();
  const merged: RequestInit = {
    ...init,
    headers: { ...headers, ...(init.headers as Record<string, string>) },
  };
  return fetch(`${API_URL}${path}`, merged);
}

export async function proxyBinaryToApi(path: string, request: Request): Promise<Response> {
  const store = await cookies();
  const token = store.get('session')?.value;
  const contentType = request.headers.get('content-type') ?? 'application/octet-stream';
  const body = await request.arrayBuffer();
  return fetch(`${API_URL}${path}`, {
    method: request.method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      'Content-Type': contentType,
    },
    body,
  });
}

export { API_URL };

/** Relays an upstream API response as JSON, tolerating empty or non-JSON bodies. */
export async function relayJson(res: Response): Promise<Response> {
  const text = await res.text();
  let data: unknown = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: 'پاسخ سرور خوانده نشد.' };
    }
  }
  return Response.json(data, { status: res.status });
}

export function unavailable(): Response {
  return Response.json({ error: 'ارتباط با سرور برقرار نشد. کمی بعد دوباره تلاش کنید.' }, { status: 503 });
}
