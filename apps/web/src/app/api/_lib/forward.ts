import { proxyToApi, relayJson, unavailable } from '@/lib/server/proxy';

/** The browser's address, so the API can rate limit per visitor. */
export function clientHeaders(request: Request): Record<string, string> {
  const forwarded = request.headers.get('x-forwarded-for');
  return forwarded ? { 'X-Forwarded-For': forwarded } : {};
}

/** Calls the Go API and relays its JSON; a dead API becomes a Persian 503. */
export async function forward(path: string, init: RequestInit = {}): Promise<Response> {
  try {
    return await relayJson(await proxyToApi(path, init));
  } catch {
    return unavailable();
  }
}

/** Forwards the request body unchanged, so the API does the validating. */
export async function forwardBody(path: string, request: Request, method = request.method): Promise<Response> {
  return forward(path, { method, body: await request.text(), headers: clientHeaders(request) });
}

export const seg = encodeURIComponent;
