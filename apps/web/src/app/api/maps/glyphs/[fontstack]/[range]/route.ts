import { parseGlyphs } from '@/lib/maps/server/proxy-core';
import { glyphs, tileError, tileResponse } from '@/lib/maps/server/tiles';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ fontstack: string; range: string }> };

export async function GET(req: Request, ctx: Ctx) {
  const { fontstack, range: file } = await ctx.params;
  let font: string;
  try {
    font = decodeURIComponent(fontstack);
  } catch {
    return tileError(400);
  }
  const range = parseGlyphs(font, file);
  if (!range) return tileError(400);
  try {
    return tileResponse(req, await glyphs(font, range), 2_592_000);
  } catch {
    return tileError(502);
  }
}
