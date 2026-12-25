import { inRegion, parseTile } from '@/lib/maps/server/proxy-core';
import { tileError, tileResponse, vectorTile } from '@/lib/maps/server/tiles';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ z: string; x: string; y: string }> };

export async function GET(req: Request, ctx: Ctx) {
  const { z, x, y } = await ctx.params;
  const tile = parseTile(z, x, y, 14);
  if (!tile) return tileError(400);
  if (!inRegion(tile)) return new Response(null, { status: 204 });
  try {
    return tileResponse(req, await vectorTile(tile), 604_800);
  } catch {
    return tileError(502);
  }
}
