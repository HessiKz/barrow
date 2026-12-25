import { authHeaders, unavailable } from '@/lib/server/proxy';

const API_URL = process.env.API_URL ?? 'http://localhost:8080';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const headers = await authHeaders();

  // Abort the API stream as soon as the browser goes away, or it polls forever.
  const abort = new AbortController();
  const stop = () => abort.abort();
  if (request.signal.aborted) stop();
  request.signal.addEventListener('abort', stop, { once: true });

  let upstream: Response;
  try {
    upstream = await fetch(`${API_URL}/api/sse/orders/${encodeURIComponent(id)}/location`, {
      headers: headers as Record<string, string>,
      signal: abort.signal,
      cache: 'no-store',
    });
  } catch {
    return unavailable();
  }

  // 204 tells EventSource to stop retrying; errors pass through as they are.
  if (upstream.status === 204) return new Response(null, { status: 204 });
  if (!upstream.ok || !upstream.body) {
    return new Response(upstream.body, {
      status: upstream.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const reader = upstream.body.getReader();
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) controller.close();
        else controller.enqueue(value);
      } catch {
        controller.close();
      }
    },
    cancel: stop,
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}
