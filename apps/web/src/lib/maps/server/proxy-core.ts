/**
 * Fetching and caching for the tile and glyph routes. Users in Iran may not
 * reach foreign hosts from the browser, so the server fetches for them. Only
 * fixed upstreams with validated numbers and allow-listed names are requested;
 * this is not a general proxy. Cache is memory only: the hardened service
 * cannot rely on writing to disk.
 */

const MB = 1 << 20;
const MAX_BODY = 2 * MB;

export type Body = { bytes: Uint8Array<ArrayBuffer>; type: string };

export function userAgent() {
  return process.env.MAPS_USER_AGENT?.trim() || 'maps-client/1.0';
}

/** A size-bounded LRU. Expired entries are kept as a last resort. */
export class ByteCache {
  private entries = new Map<string, { body: Body; expires: number }>();
  private size = 0;
  private max: number;
  private now: () => number;
  constructor(max: number, now: () => number = () => Date.now()) {
    this.max = max;
    this.now = now;
  }

  get(key: string): { body: Body; fresh: boolean } | null {
    const hit = this.entries.get(key);
    if (!hit) return null;
    this.entries.delete(key);
    this.entries.set(key, hit);
    return { body: hit.body, fresh: hit.expires > this.now() };
  }

  put(key: string, body: Body, ttlMs: number) {
    if (body.bytes.byteLength > this.max) return;
    this.drop(key);
    this.entries.set(key, { body, expires: this.now() + ttlMs });
    this.size += body.bytes.byteLength;
    for (const oldest of this.entries.keys()) {
      if (this.size <= this.max) break;
      this.drop(oldest);
    }
  }

  get bytes() {
    return this.size;
  }

  private drop(key: string) {
    const old = this.entries.get(key);
    if (!old) return;
    this.size -= old.body.bytes.byteLength;
    this.entries.delete(key);
  }
}

/** Skips an upstream after repeated failures or a refusal. */
export class Breaker {
  private failures = 0;
  private until = 0;

  get open() {
    return Date.now() < this.until;
  }

  succeed() {
    this.failures = 0;
    this.until = 0;
  }

  fail(status = 0) {
    this.failures += 1;
    const refused = status === 401 || status === 403 || status === 429;
    if (refused) this.until = Date.now() + 5 * 60_000;
    else if (this.failures >= 5) this.until = Date.now() + 30_000;
  }

  state() {
    return this.open
      ? { available: false, reason: 'cooling down after failures' }
      : { available: true, reason: this.failures ? 'recent failures' : 'ok' };
  }
}

/** Caps parallel requests, out of courtesy to the public servers. */
export function limiter(max: number) {
  let active = 0;
  const queue: Array<() => void> = [];
  return async <T>(task: () => Promise<T>): Promise<T> => {
    // A woken waiter inherits the finished task's slot.
    if (active >= max) await new Promise<void>((resolve) => queue.push(resolve));
    else active += 1;
    try {
      return await task();
    } finally {
      const next = queue.shift();
      if (next) next();
      else active -= 1;
    }
  };
}

export class UpstreamError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }
}

/** GET with a timeout, a size limit and a content-type check. */
export async function fetchBytes(url: string, accept: RegExp, timeoutMs = 6000, maxBytes = MAX_BODY): Promise<Body> {
  const res = await fetch(url, {
    headers: { 'User-Agent': userAgent() },
    cache: 'no-store',
    signal: AbortSignal.timeout(timeoutMs),
  });
  const type = res.headers.get('content-type') ?? '';
  if (!res.ok || !accept.test(type) || !res.body) {
    await res.body?.cancel();
    throw new UpstreamError(`upstream ${res.status} ${type}`, res.status);
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new UpstreamError('upstream response too large');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  return { bytes, type };
}

export type Tile = { z: number; x: number; y: number };

export function parseTile(z: string, x: string, y: string, maxZoom: number): Tile | null {
  if (![z, x, y].every((v) => /^(0|[1-9]\d{0,6})$/.test(v))) return null;
  const t = { z: Number(z), x: Number(x), y: Number(y) };
  if (t.z > maxZoom || t.x >= 2 ** t.z || t.y >= 2 ** t.z) return null;
  return t;
}

function inIranBounds({ z, x, y }: Tile): boolean {
  const n = 2 ** z;
  const tileX = (lng: number) => Math.floor(((lng + 180) / 360) * n);
  const tileY = (lat: number) => {
    const r = (lat * Math.PI) / 180;
    return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  };
  return x >= tileX(42) && x <= tileX(66) && y >= tileY(42) && y <= tileY(22);
}

/**
 * Detailed tiles are only served around Iran, which is all the app covers, so
 * the route cannot be used to mirror the world.
 */
export function inRegion(tile: Tile): boolean {
  if (tile.z <= 7) return true;
  return inIranBounds(tile);
}

/** Traffic tiles are restricted to Iran at every zoom level. */
export function inIranServiceArea(tile: Tile): boolean {
  return inIranBounds(tile);
}

export const LOCAL_FONT_FALLBACK: Record<string, string> = {
  'Estedad Medium': 'Noto Sans Regular',
  'Estedad Bold': 'Noto Sans Bold',
};

export const FONTS = ['Noto Sans Regular', 'Noto Sans Bold', ...Object.keys(LOCAL_FONT_FALLBACK)];

/** Returns the glyph range ("0-255") when the request is one we serve. */
export function parseGlyphs(fontstack: string, file: string): string | null {
  const m = /^(\d{1,5})-(\d{1,5})\.pbf$/.exec(file);
  if (!m || !FONTS.includes(fontstack)) return null;
  const from = Number(m[1]);
  if (from % 256 !== 0 || from > 65280 || Number(m[2]) !== from + 255) return null;
  return `${from}-${from + 255}`;
}
