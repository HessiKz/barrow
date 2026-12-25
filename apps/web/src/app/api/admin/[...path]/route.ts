import { proxyToApi, relayJson, unavailable } from '@/lib/server/proxy';

async function relay(request: Request, path: string[], method: string) {
  const qs = new URL(request.url).search;
  const target = `/api/admin/${path.join('/')}${qs}`;
  try {
    const init: RequestInit = { method };
    if (method !== 'GET' && method !== 'HEAD') {
      init.body = await request.text();
    }
    return relayJson(await proxyToApi(target, init));
  } catch {
    return unavailable();
  }
}

export async function GET(request: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  return relay(request, path, 'GET');
}

export async function POST(request: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  return relay(request, path, 'POST');
}

export async function PUT(request: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  return relay(request, path, 'PUT');
}

export async function DELETE(request: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  return relay(request, path, 'DELETE');
}
