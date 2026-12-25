/**
 * Server-side proxy for Neshan live traffic vector tiles.
 *
 * Security & quota invariants:
 * - NESHAN_TRAFFIC_KEY is server-only and must never appear in any response,
 *   client URL, thrown error message, or log line.
 * - Restricted to Iran's service area and zoom <= 14.
 * - Cached for 120 s (including 204/404 empty tiles), single-flighted per tile,
 *   capped at 2 upstream fetches per tile per 120 s window and a daily ceiling
 *   (NESHAN_TRAFFIC_DAILY_MAX, default 5000).
 * - Missing key, HTTP 48x (481 quota / key problem), 401/403/429, or repeated
 *   failures mark traffic unavailable for 5 minutes before retrying; never
 *   invents traffic data.
 */

import { gunzipSync, gzipSync } from 'node:zlib';
import { ByteCache, inIranServiceArea, limiter, userAgent, type Body, type Tile } from './proxy-core';

const DEFAULT_TRAFFIC_URL = 'https://api.neshan.org/traffic/{z}/{x}/{y}/sdk?key={key}';
const DEFAULT_DAILY_MAX = 5000;
const CACHE_TTL_MS = 120_000;
const COOLDOWN_MS = 5 * 60_000;
const FAILURE_THRESHOLD = 3;
const MAX_TILE_FETCHES_PER_WINDOW = 2;
const DEFAULT_TIMEOUT_MS = 6_000;
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;
const PROTOBUF = /protobuf|mapbox-vector-tile|octet-stream/i;
const EMPTY_TYPE = 'application/x-barrow-empty';

export const TRAFFIC_ATTRIBUTION = 'نشان';
export const TRAFFIC_MAX_ZOOM = 14;
export const TRAFFIC_CACHE_SECONDS = 120;

export type TrafficStatus = {
  available: boolean;
  attribution: string;
};

export type TrafficTileResult =
  | { kind: 'tile'; body: Body }
  | { kind: 'empty' }
  | { kind: 'unavailable' };

export type TrafficProxyOptions = {
  getKey?: () => string;
  getUrlTemplate?: () => string;
  getDailyMax?: () => number;
  now?: () => number;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxBytes?: number;
  cacheBytes?: number;
  maxConcurrent?: number;
};

function parseDailyMax(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') return DEFAULT_DAILY_MAX;
  if (!/^\d{1,8}$/.test(raw.trim())) return DEFAULT_DAILY_MAX;
  return Number(raw.trim());
}

/** Formats upstream URL without ever returning it to callers or logs. */
function buildUpstreamUrl(template: string, tile: Tile, key: string): string {
  const withCoords = template
    .replaceAll('{z}', String(tile.z))
    .replaceAll('{x}', String(tile.x))
    .replaceAll('{y}', String(tile.y));
  if (withCoords.includes('{key}')) {
    return withCoords.replaceAll('{key}', encodeURIComponent(key));
  }
  const url = new URL(withCoords);
  url.searchParams.set('key', key);
  return url.toString();
}

function utcDayKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function isKeyOrQuotaStatus(status: number): boolean {
  return (status >= 480 && status <= 489) || status === 401 || status === 403 || status === 429;
}

export function createTrafficProxy(opts: TrafficProxyOptions = {}) {
  const getKey = opts.getKey ?? (() => process.env.NESHAN_TRAFFIC_KEY?.trim() || '');
  const getUrlTemplate = opts.getUrlTemplate ?? (() => process.env.NESHAN_TRAFFIC_URL?.trim() || DEFAULT_TRAFFIC_URL);
  const getDailyMax = opts.getDailyMax ?? (() => parseDailyMax(process.env.NESHAN_TRAFFIC_DAILY_MAX));
  const now = opts.now ?? (() => Date.now());
  const fetchImpl = opts.fetchImpl ?? globalThis.fetch;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
  const cache = new ByteCache(opts.cacheBytes ?? 16 * 1024 * 1024, now);
  const slots = limiter(opts.maxConcurrent ?? 8);

  const inflight = new Map<string, Promise<TrafficTileResult>>();
  const tileWindow = new Map<string, number[]>();
  let consecutiveFailures = 0;
  let cooldownUntil = 0;
  let dailyDay = utcDayKey(now());
  let dailyCount = 0;

  function syncDay(ts: number) {
    const today = utcDayKey(ts);
    if (today !== dailyDay) {
      dailyDay = today;
      dailyCount = 0;
    }
  }

  function isCoolingDown(ts: number): boolean {
    return ts < cooldownUntil;
  }

  function tripCooldown(ts: number) {
    cooldownUntil = ts + COOLDOWN_MS;
    consecutiveFailures = 0;
  }

  function recordFailure(ts: number, status = 0) {
    if (isKeyOrQuotaStatus(status)) {
      tripCooldown(ts);
      return;
    }
    consecutiveFailures += 1;
    if (consecutiveFailures >= FAILURE_THRESHOLD) {
      tripCooldown(ts);
    }
  }

  function recordSuccess() {
    consecutiveFailures = 0;
    cooldownUntil = 0;
  }

  function canFetchTileNow(tileKey: string, ts: number): boolean {
    const cutoff = ts - CACHE_TTL_MS;
    const prev = tileWindow.get(tileKey)?.filter((t) => t > cutoff) ?? [];
    if (prev.length === 0) tileWindow.delete(tileKey);
    else tileWindow.set(tileKey, prev);
    return prev.length < MAX_TILE_FETCHES_PER_WINDOW;
  }

  function markTileFetch(tileKey: string, ts: number) {
    const cutoff = ts - CACHE_TTL_MS;
    const prev = tileWindow.get(tileKey)?.filter((t) => t > cutoff) ?? [];
    prev.push(ts);
    tileWindow.set(tileKey, prev);
    // Bound map growth under long-running traffic patterns.
    if (tileWindow.size > 10_000) {
      for (const [k, list] of tileWindow) {
        if (list.every((t) => t <= cutoff)) tileWindow.delete(k);
        if (tileWindow.size <= 8_000) break;
      }
    }
  }

  function status(): TrafficStatus {
    const ts = now();
    syncDay(ts);
    const key = getKey();
    const dailyMax = getDailyMax();
    const available = Boolean(key) && !isCoolingDown(ts) && dailyCount < dailyMax;
    return { available, attribution: TRAFFIC_ATTRIBUTION };
  }

  async function fetchUpstreamTile(tile: Tile, tileKey: string): Promise<TrafficTileResult> {
    const ts = now();
    syncDay(ts);
    const key = getKey();
    if (!key || isCoolingDown(ts) || dailyCount >= getDailyMax()) {
      return { kind: 'unavailable' };
    }
    if (!canFetchTileNow(tileKey, ts)) {
      return { kind: 'unavailable' };
    }

    let url: string;
    try {
      url = buildUpstreamUrl(getUrlTemplate(), tile, key);
    } catch {
      recordFailure(ts);
      return { kind: 'unavailable' };
    }

    markTileFetch(tileKey, ts);
    dailyCount += 1;

    return slots(async () => {
      try {
        const res = await fetchImpl(url, {
          headers: { 'User-Agent': userAgent() },
          cache: 'no-store',
          signal: AbortSignal.timeout(timeoutMs),
        });

        if (res.status === 204 || res.status === 404) {
          await res.body?.cancel();
          recordSuccess();
          cache.put(tileKey, { bytes: new Uint8Array(0), type: EMPTY_TYPE }, CACHE_TTL_MS);
          return { kind: 'empty' };
        }

        const contentType = res.headers.get('content-type') ?? '';
        if (!res.ok || !PROTOBUF.test(contentType) || !res.body) {
          await res.body?.cancel();
          recordFailure(now(), res.status);
          return { kind: 'unavailable' };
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
            recordFailure(now());
            return { kind: 'unavailable' };
          }
          chunks.push(value);
        }

        recordSuccess();
        if (total === 0) {
          cache.put(tileKey, { bytes: new Uint8Array(0), type: EMPTY_TYPE }, CACHE_TTL_MS);
          return { kind: 'empty' };
        }

        const raw = new Uint8Array(total);
        let at = 0;
        for (const chunk of chunks) {
          raw.set(chunk, at);
          at += chunk.byteLength;
        }
        const body: Body = {
          bytes: raw[0] === 0x1f && raw[1] === 0x8b ? raw : new Uint8Array(gzipSync(raw)),
          type: 'application/x-protobuf',
        };
        cache.put(tileKey, body, CACHE_TTL_MS);
        return { kind: 'tile', body };
      } catch {
        // Never surface raw fetch/URL errors: they could contain the API key.
        recordFailure(now());
        return { kind: 'unavailable' };
      }
    });
  }

  async function getTile(tile: Tile): Promise<TrafficTileResult> {
    if (tile.z > TRAFFIC_MAX_ZOOM || !inIranServiceArea(tile)) {
      return { kind: 'empty' };
    }
    const tileKey = `t/${tile.z}/${tile.x}/${tile.y}`;
    const hit = cache.get(tileKey);
    if (hit?.fresh) {
      return hit.body.type === EMPTY_TYPE ? { kind: 'empty' } : { kind: 'tile', body: hit.body };
    }

    const ts = now();
    syncDay(ts);
    if (!getKey() || isCoolingDown(ts) || dailyCount >= getDailyMax()) {
      return { kind: 'unavailable' };
    }

    let pending = inflight.get(tileKey);
    if (!pending) {
      pending = fetchUpstreamTile(tile, tileKey).finally(() => inflight.delete(tileKey));
      inflight.set(tileKey, pending);
    }
    return pending;
  }

  /** Exposed for tests to inspect quota counters without touching secrets. */
  function metrics() {
    syncDay(now());
    return { dailyCount, dailyDay, coolingDown: isCoolingDown(now()) };
  }

  return { status, getTile, metrics };
}

const defaultProxy = createTrafficProxy();

export function trafficStatus(): TrafficStatus {
  return defaultProxy.status();
}

export function trafficTile(tile: Tile): Promise<TrafficTileResult> {
  return defaultProxy.getTile(tile);
}

/** Builds a short-lived HTTP response for live traffic tiles (no 24h stale cache). */
export function trafficTileResponse(req: Request, body: Body): Response {
  const headers: Record<string, string> = {
    'Content-Type': body.type,
    'Cache-Control': `public, max-age=${TRAFFIC_CACHE_SECONDS}`,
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
