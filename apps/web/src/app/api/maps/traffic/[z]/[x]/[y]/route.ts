import { parseTile } from '@/lib/maps/server/proxy-core';
import { tileError } from '@/lib/maps/server/tiles';
import {
  TRAFFIC_CACHE_SECONDS,
  TRAFFIC_MAX_ZOOM,
  trafficTile,
  trafficTileResponse,
} from '@/lib/maps/server/traffic';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ z: string; x: string; y: string }> };

export async function GET(req: Request, ctx: Ctx) {
  const { z, x, y } = await ctx.params;
  const tile = parseTile(z, x, y, TRAFFIC_MAX_ZOOM);
  if (!tile) return tileError(400);

  const result = await trafficTile(tile);
  if (result.kind === 'empty') {
    return new Response(null, {
      status: 204,
      headers: {
        'Cache-Control': `public, max-age=${TRAFFIC_CACHE_SECONDS}`,
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }
  if (result.kind === 'unavailable') {
    return Response.json(
      { error: 'traffic unavailable' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  return trafficTileResponse(req, result.body);
}
