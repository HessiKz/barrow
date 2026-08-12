import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ z: string; x: string; y: string }> };

/** پروکسی تایل نقشه از دامنهٔ خودمان — تایل‌های خارجی در ایران اغلب بلوک می‌شوند */
export async function GET(_req: Request, ctx: Ctx) {
  const { z, x, y: rawY } = await ctx.params;
  const y = rawY.replace(/\.png$/i, '');

  if (![z, x, y].every((v) => /^\d+$/.test(v))) {
    return NextResponse.json({ error: 'bad tile' }, { status: 400 });
  }

  const zi = Number(z);
  const xi = Number(x);
  const yi = Number(y);
  if (zi < 0 || zi > 20 || xi < 0 || yi < 0) {
    return NextResponse.json({ error: 'out of range' }, { status: 400 });
  }

  // Quiet unlabeled basemap — baked-in Latin tile fonts look bad in-app.
  // Fallback keeps streets visible if Carto nolabels is blocked.
  const sources = [
    `https://a.basemaps.cartocdn.com/light_nolabels/${zi}/${xi}/${yi}@2x.png`,
    `https://b.basemaps.cartocdn.com/light_nolabels/${zi}/${xi}/${yi}.png`,
    `https://a.basemaps.cartocdn.com/light_all/${zi}/${xi}/${yi}@2x.png`,
    `https://tile.openstreetmap.org/${zi}/${xi}/${yi}.png`,
  ];

  for (const url of sources) {
    try {
      const upstream = await fetch(url, {
        headers: {
          'User-Agent': 'BarrowMapProxy/1.0 (ai-barrow.ir)',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        },
        // Style changes must not reuse an old upstream PNG for a day.
        cache: 'no-store',
      });
      if (!upstream.ok) continue;
      const ctype = upstream.headers.get('content-type') || '';
      if (!ctype.includes('image')) continue;
      const buf = await upstream.arrayBuffer();
      if (buf.byteLength < 200) continue;
      return new NextResponse(buf, {
        status: 200,
        headers: {
          'Content-Type': ctype.includes('png') ? 'image/png' : ctype,
          // Versioned tile URLs (?v=) are the real cache key; keep CDN-friendly TTL.
          'Cache-Control': 'public, max-age=604800, s-maxage=604800, stale-while-revalidate=86400',
          'Access-Control-Allow-Origin': '*',
        },
      });
    } catch {
      /* try next source */
    }
  }

  return NextResponse.json({ error: 'tile unavailable' }, { status: 502 });
}
