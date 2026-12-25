import { gzipSync, gunzipSync } from 'node:zlib';
import { createLocalGlyphLoader } from './glyphs';
import { Breaker, ByteCache, fetchBytes, limiter, UpstreamError, type Body, type Tile } from './proxy-core';

const DAY = 86_400_000;

const vectorBase = () => (process.env.MAPS_VECTOR_URL || 'https://tiles.openfreemap.org').replace(/\/+$/, '');

// Both are OpenStreetMap community servers. Their policies ask for an
// identifying User-Agent, caching and little parallelism.
const rasterSources = () => [
  { name: 'osm-raster', url: process.env.MAPS_RASTER_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png' },
  { name: 'osmfr-raster', url: process.env.MAPS_RASTER_FALLBACK_URL || 'https://a.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png' },
];

const cache = new ByteCache(40 * 1024 * 1024);
const inflight = new Map<string, Promise<Body>>();
const breakers: Record<string, Breaker> = {
  openfreemap: new Breaker(),
  'osm-raster': new Breaker(),
  'osmfr-raster': new Breaker(),
};
const vectorSlots = limiter(12);
const rasterSlots = limiter(2);

export function tileProviderStates() {
  return Object.fromEntries(Object.entries(breakers).map(([name, b]) => [name, b.state()]));
}

async function guarded(name: string, task: () => Promise<Body>): Promise<Body> {
  const breaker = breakers[name];
  if (breaker.open) throw new UpstreamError(`${name} cooling down`);
  try {
    const body = await task();
    breaker.succeed();
    return body;
  } catch (err) {
    const status = err instanceof UpstreamError ? err.status : 0;
    // A missing tile is an answer, not an outage.
    if (status !== 404) breaker.fail(status);
    throw err;
  }
}

/** Cache, share concurrent misses, and serve a stale copy if upstream fails. */
function cached(key: string, ttlMs: number, load: () => Promise<Body>): Promise<Body> {
  const hit = cache.get(key);
  if (hit?.fresh) return Promise.resolve(hit.body);
  let pending = inflight.get(key);
  if (!pending) {
    pending = load()
      .then((body) => {
        cache.put(key, body, ttlMs);
        return body;
      })
      .catch((err) => {
        if (hit) return hit.body;
        throw err;
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, pending);
  }
  return pending;
}

const PROTOBUF = /protobuf|mapbox-vector-tile|octet-stream/i;

/** Stored gzipped: half the memory, half the bytes to a phone. */
const squeeze = (body: Body): Body => ({ bytes: new Uint8Array(gzipSync(body.bytes)), type: 'application/x-protobuf' });

/** The tile URL is versioned and changes weekly, so read it from TileJSON. */
async function vectorTemplate(): Promise<string> {
  const base = vectorBase();
  const body = await cached('tilejson', 3_600_000, () => fetchBytes(`${base}/planet`, /json/i));
  const template = (JSON.parse(new TextDecoder().decode(body.bytes)) as { tiles?: string[] }).tiles?.[0];
  // Never follow the answer to another host.
  if (!template?.startsWith(`${base}/`)) throw new UpstreamError('unexpected tile template');
  return template;
}

const fill = (template: string, { z, x, y }: Tile) =>
  template.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));

export function vectorTile(tile: Tile) {
  return cached(`v/${tile.z}/${tile.x}/${tile.y}`, 7 * DAY, () =>
    guarded('openfreemap', () =>
      vectorSlots(async () => squeeze(await fetchBytes(fill(await vectorTemplate(), tile), PROTOBUF))),
    ),
  );
}

function upstreamGlyphs(font: string, range: string) {
  const url = () => `${vectorBase()}/fonts/${encodeURIComponent(font)}/${range}.pbf`;
  return cached(`g/${font}/${range}`, 30 * DAY, () =>
    guarded('openfreemap', async () =>
      // One retry: a missing range leaves the map drawing its labels in a system font until reload.
      squeeze(await fetchBytes(url(), PROTOBUF).catch(() => fetchBytes(url(), PROTOBUF))),
    ),
  );
}

const loadLocalOrFallbackGlyph = createLocalGlyphLoader({ fallback: upstreamGlyphs });

export function glyphs(font: string, range: string) {
  return cached(`g/${font}/${range}`, 30 * DAY, () => loadLocalOrFallbackGlyph(font, range));
}

export function rasterTile(tile: Tile) {
  return cached(`r/${tile.z}/${tile.x}/${tile.y}`, 7 * DAY, async () => {
    let last: unknown;
    for (const source of rasterSources()) {
      try {
        return await guarded(source.name, () => rasterSlots(() => fetchBytes(fill(source.url, tile), /^image\//i)));
      } catch (err) {
        last = err;
      }
    }
    throw last;
  });
}

/** Builds the response, unzipping only for a client that cannot. */
export function tileResponse(req: Request, body: Body, maxAge: number): Response {
  const headers: Record<string, string> = {
    'Content-Type': body.type,
    'Cache-Control': `public, max-age=${maxAge}, stale-while-revalidate=86400`,
    'X-Content-Type-Options': 'nosniff',
  };
  let bytes = body.bytes;
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    headers.Vary = 'Accept-Encoding';
    if (/\bgzip\b/.test(req.headers.get('accept-encoding') ?? '')) headers['Content-Encoding'] = 'gzip';
    else bytes = new Uint8Array(gunzipSync(bytes));
  }
  return new Response(bytes, { headers });
}

export function tileError(status: 400 | 502): Response {
  return Response.json(
    { error: status === 400 ? 'bad tile' : 'tile unavailable' },
    { status, headers: { 'Cache-Control': 'no-store' } },
  );
}
