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
