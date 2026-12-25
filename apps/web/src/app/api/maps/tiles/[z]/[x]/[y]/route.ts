import { inRegion, parseTile } from '@/lib/maps/server/proxy-core';
import { rasterTile, tileError, tileResponse } from '@/lib/maps/server/tiles';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ z: string; x: string; y: string }> };

// A transparent pixel: outside the served region there is nothing to draw.
const BLANK = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

/** OSM raster tiles, the fallback base map. */
export async function GET(req: Request, ctx: Ctx) {
  const { z, x, y } = await ctx.params;
  const tile = parseTile(z, x, y.replace(/\.png$/i, ''), 19);
  if (!tile) return tileError(400);
  if (!inRegion(tile)) return tileResponse(req, { bytes: new Uint8Array(BLANK), type: 'image/png' }, 604_800);
  try {
    return tileResponse(req, await rasterTile(tile), 604_800);
  } catch {
    return tileError(502);
  }
}
