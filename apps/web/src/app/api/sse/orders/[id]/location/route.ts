import { authHeaders } from '@/lib/server/proxy';

const API_URL = process.env.API_URL ?? 'http://localhost:8080';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const headers = await authHeaders();
  const upstream = await fetch(`${API_URL}/api/sse/orders/${id}/location`, {
    headers: { ...(headers as Record<string, string>) },
  });

  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  });
}
