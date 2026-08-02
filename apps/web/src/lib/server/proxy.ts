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

export { API_URL };
