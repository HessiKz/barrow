import { SERVICE_UNAVAILABLE_FA } from '@/lib/i18n/user-error';
import { proxyToApi, relayJson } from '@/lib/server/proxy';

/** Relays a map query to the Go API, dropping it when the browser gives up. */
export async function forwardToApi(req: Request, path: string, params: URLSearchParams) {
  const visitor = req.headers.get('x-forwarded-for');
  try {
    const res = await proxyToApi(`${path}?${params}`, {
      cache: 'no-store',
      signal: AbortSignal.any([req.signal, AbortSignal.timeout(14_000)]),
      headers: visitor ? { 'X-Forwarded-For': visitor } : {},
    });
    return await relayJson(res);
  } catch {
    return Response.json({ error: SERVICE_UNAVAILABLE_FA }, { status: 503 });
  }
}

export function pick(req: Request, keys: string[]) {
  const from = new URL(req.url).searchParams;
  const to = new URLSearchParams();
  for (const key of keys) {
    const value = from.get(key)?.trim();
    if (value) to.set(key, value);
  }
  return to;
}
