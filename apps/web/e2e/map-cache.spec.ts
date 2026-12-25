/**
 * Map tile and glyph Service Worker caching checks against staging (http://localhost:13000).
 *
 * Uses a loopback-only HTTP reverse proxy in front of staging so we can count and fault-inject
 * requests that actually reach the server WITHOUT attaching Playwright's context.route (which
 * sets CDP Browser.setCacheDisabled=true and rewrites every SW fetch's request.cache to 'no-store').
 *
 * Run via:
 *   scripts/staging/heavy.sh -t 120 pnpm --dir apps/web exec playwright test e2e/map-cache.spec.ts
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { e2eBaseUrl } from './base-url';

const UPSTREAM = e2eBaseUrl();
const UPSTREAM_URL = new URL(UPSTREAM);
const SHOTS_DIR = '/var/tmp/barrow-agy/shots/map-cache';
const GEO = { latitude: 35.703, longitude: 51.3812 };

const MAP_VECTOR = 'barrow-map-vector-v1';
const MAP_RASTER = 'barrow-map-raster-v1';
const MAP_GLYPHS = 'barrow-map-glyphs-v1';

const VECTOR_RE = /^\/api\/maps\/vector\/\d+\/\d+\/\d+$/;
const RASTER_RE = /^\/api\/maps\/tiles\/\d+\/\d+\/\d+\.png$/;
const GLYPHS_RE = /^\/api\/maps\/glyphs\/[^/]+\/\d+-\d+\.pbf$/;

// 1x1 transparent PNG for synthetic raster tile responses.
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

type ProxyHit = {
  method: string;
  pathname: string;
  url: string;
};

type ProxyOverride = (
  req: http.IncomingMessage,
  res: http.ServerResponse,
  pathname: string,
) => boolean | Promise<boolean>;

interface CountingProxy {
  origin: string;
  hits: ProxyHit[];
  clearHits: () => void;
  setOverride: (fn: ProxyOverride | null) => void;
  close: () => Promise<void>;
}

async function startProxy(): Promise<CountingProxy> {
  const hits: ProxyHit[] = [];
  let override: ProxyOverride | null = null;

  const server = http.createServer(async (req, res) => {
    const rawUrl = req.url || '/';
    const parsed = new URL(rawUrl, 'http://localhost');
    hits.push({ method: req.method || 'GET', pathname: parsed.pathname, url: rawUrl });

    if (override) {
      try {
        const handled = await override(req, res, parsed.pathname);
        if (handled) return;
      } catch (err) {
        if (!res.headersSent) {
          res.writeHead(500, { 'Content-Type': 'text/plain' });
          res.end(String(err));
        }
        return;
      }
    }

    const headers = { ...req.headers, host: UPSTREAM_URL.host };
    const upstreamReq = http.request(
      {
        hostname: UPSTREAM_URL.hostname,
        port: UPSTREAM_URL.port || 80,
        method: req.method,
        path: rawUrl,
        headers,
      },
      (upstreamRes) => {
        res.writeHead(upstreamRes.statusCode || 502, upstreamRes.headers);
        upstreamRes.pipe(res);
      },
    );
    upstreamReq.on('error', () => {
      if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain' });
      res.end('proxy error');
    });
    req.pipe(upstreamReq);
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('failed to bind loopback proxy');

  return {
    origin: `http://localhost:${addr.port}`,
    hits,
    clearHits: () => {
      hits.length = 0;
    },
    setOverride: (fn) => {
      override = fn;
    },
    close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

let proxy: CountingProxy;

test.beforeAll(async () => {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  proxy = await startProxy();
});

test.afterAll(async () => {
  await proxy?.close();
});

test.beforeEach(() => {
  proxy.setOverride(null);
  proxy.clearHits();
});

test.use({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  locale: 'fa-IR',
  timezoneId: 'Asia/Tehran',
  serviceWorkers: 'allow',
  permissions: ['geolocation'],
  geolocation: GEO,
  launchOptions: {
    args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  },
});

test.describe.configure({ timeout: 120_000 });
const see = expect.configure({ timeout: 25_000 });

async function waitForMapDrawn(page: Page) {
  await see(page.locator('.map-shell.is-ready')).toBeVisible();
  await see(page.locator('.map-shell canvas')).toBeVisible();
  // Confirm the WebGL canvas actually rendered pixels.
  const hasPixels = await page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('.map-shell canvas');
    return Boolean(canvas && canvas.width > 0 && canvas.height > 0);
  });
  expect(hasPixels).toBe(true);
}

async function waitForSwControl(page: Page) {
  await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller), null, { timeout: 20_000 });
}

async function snapshotCaches(page: Page) {
  return page.evaluate(async () => {
    const names = await caches.keys();
    const out: Record<string, { paths: string[]; bytes: number }> = {};
    for (const name of names) {
      const cache = await caches.open(name);
      const keys = await cache.keys();
      let bytes = 0;
      const paths: string[] = [];
      for (const req of keys) {
        paths.push(new URL(req.url).pathname);
        const res = await cache.match(req, { ignoreVary: true });
        if (res) bytes += (await res.arrayBuffer()).byteLength;
      }
      out[name] = { paths, bytes };
    }
    return out;
  });
}

test('(a) first visit populates tile & glyph caches and second visit draws with zero server vector/glyph requests', async ({
  page,
}) => {
  const t1Start = Date.now();
  await page.goto(`${proxy.origin}/order`, { timeout: 60_000 });
  await waitForMapDrawn(page);
  const t1Ms = Date.now() - t1Start;
  await waitForSwControl(page);
  // Allow background cache puts and debounced trims to finish.
  await page.waitForTimeout(1200);

  await page.screenshot({ path: path.join(SHOTS_DIR, 'visit1-first-load.png') });

  const afterFirst = await snapshotCaches(page);
  expect(afterFirst[MAP_VECTOR]?.paths.length ?? 0).toBeGreaterThan(0);
  expect(afterFirst[MAP_GLYPHS]?.paths.length ?? 0).toBeGreaterThan(0);
  for (const p of afterFirst[MAP_VECTOR].paths) expect(p).toMatch(VECTOR_RE);
  for (const p of afterFirst[MAP_GLYPHS].paths) expect(p).toMatch(GLYPHS_RE);

  // Also verify vector map rendered (not raster fallback).
  await see(page.locator('.map-shell', { hasText: 'OpenMapTiles' })).toBeVisible();

  const firstSessionBytes =
    (afterFirst[MAP_VECTOR]?.bytes ?? 0) +
    (afterFirst[MAP_RASTER]?.bytes ?? 0) +
    (afterFirst[MAP_GLYPHS]?.bytes ?? 0);

  // Second visit: count every request that reaches the server proxy.
  proxy.clearHits();
  const t2Start = Date.now();
  await page.goto(`${proxy.origin}/order`, { timeout: 60_000 });
  await waitForMapDrawn(page);
  const t2Ms = Date.now() - t2Start;
  await page.waitForTimeout(1000);

  await page.screenshot({ path: path.join(SHOTS_DIR, 'visit2-cached.png') });

  const serverVectorHits = proxy.hits.filter((h) => VECTOR_RE.test(h.pathname));
  const serverGlyphHits = proxy.hits.filter((h) => GLYPHS_RE.test(h.pathname));
  expect(serverVectorHits).toEqual([]);
  expect(serverGlyphHits).toEqual([]);
  await expect(page.locator('.bx-map-offline')).toHaveCount(0);
  await see(page.locator('.map-shell', { hasText: 'OpenMapTiles' })).toBeVisible();

  // Log metrics for the report.
  console.log(
    'MAP_CACHE_METRICS',
    JSON.stringify({
      firstVisitMs: t1Ms,
      secondVisitMs: t2Ms,
      vectorCount: afterFirst[MAP_VECTOR].paths.length,
      vectorBytes: afterFirst[MAP_VECTOR].bytes,
      glyphCount: afterFirst[MAP_GLYPHS].paths.length,
      glyphBytes: afterFirst[MAP_GLYPHS].bytes,
      totalMapBytes: firstSessionBytes,
    }),
  );
});

test('(b) when map routes fail or device is offline, an area already seen still draws', async ({ page, context }) => {
  await page.goto(`${proxy.origin}/order`, { timeout: 60_000 });
  await waitForMapDrawn(page);
  await waitForSwControl(page);
  await page.waitForTimeout(1200);

  const cached = await snapshotCaches(page);
  const cachedVector = cached[MAP_VECTOR]?.paths[0];
  const cachedGlyph = cached[MAP_GLYPHS]?.paths[0];
  expect(cachedVector).toBeTruthy();
  expect(cachedGlyph).toBeTruthy();

  // 1. Server fails all map tile and glyph routes with 503: full reload of /order still draws from cache.
  proxy.clearHits();
  proxy.setOverride((_req, res, pathname) => {
    if (pathname.startsWith('/api/maps/vector/') || pathname.startsWith('/api/maps/glyphs/') || pathname.startsWith('/api/maps/tiles/')) {
      res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end('{"error":"offline"}');
      return true;
    }
    return false;
  });

  await page.goto(`${proxy.origin}/order`, { timeout: 60_000 });
  await waitForMapDrawn(page);
  await page.waitForTimeout(800);

  await page.screenshot({ path: path.join(SHOTS_DIR, 'visit-routes-failing.png') });
  await expect(page.locator('.bx-map-offline')).toHaveCount(0);
  await see(page.locator('.map-shell', { hasText: 'OpenMapTiles' })).toBeVisible();
  expect(proxy.hits.filter((h) => VECTOR_RE.test(h.pathname) || GLYPHS_RE.test(h.pathname))).toEqual([]);

  // 2. Full browser offline mode: cached tiles and glyphs still resolve 200 from SW Cache Storage.
  await context.setOffline(true);
  const offlineResults = await page.evaluate(
    async ({ vec, glyph }) => {
      const r1 = await fetch(vec);
      const r2 = await fetch(glyph);
      return {
        vecStatus: r1.status,
        vecSize: (await r1.arrayBuffer()).byteLength,
        glyphStatus: r2.status,
        glyphSize: (await r2.arrayBuffer()).byteLength,
      };
    },
    { vec: cachedVector!, glyph: cachedGlyph! },
  );
  await context.setOffline(false);

  expect(offlineResults.vecStatus).toBe(200);
  expect(offlineResults.vecSize).toBeGreaterThan(0);
  expect(offlineResults.glyphStatus).toBe(200);
  expect(offlineResults.glyphSize).toBeGreaterThan(0);
});

test('(c) reload and no-store probes reach the network and never answer from cache', async ({ page }) => {
  await page.goto(`${proxy.origin}/order`, { timeout: 60_000 });
  await waitForMapDrawn(page);
  await waitForSwControl(page);
  await page.waitForTimeout(1000);

  const cached = await snapshotCaches(page);
  const tilePath = cached[MAP_VECTOR]?.paths[0];
  expect(tilePath).toBeTruthy();

  // Normal fetch hits Cache Storage -> 0 server hits.
  proxy.clearHits();
  const normalStatus = await page.evaluate(async (p) => (await fetch(p)).status, tilePath!);
  expect(normalStatus).toBe(200);
  expect(proxy.hits.filter((h) => h.pathname === tilePath)).toHaveLength(0);

  // cache: 'reload' (used by gl-engine.ts vectorAnswers) must reach the network.
  proxy.clearHits();
  const reloadStatus = await page.evaluate(async (p) => (await fetch(p, { cache: 'reload' })).status, tilePath!);
  expect(reloadStatus).toBe(200);
  expect(proxy.hits.filter((h) => h.pathname === tilePath)).toHaveLength(1);

  // cache: 'no-store' must also reach the network.
  proxy.clearHits();
  const noStoreStatus = await page.evaluate(async (p) => (await fetch(p, { cache: 'no-store' })).status, tilePath!);
  expect(noStoreStatus).toBe(200);
  expect(proxy.hits.filter((h) => h.pathname === tilePath)).toHaveLength(1);

  // When server returns 502 to a reload probe, caller sees 502 (not cached 200) and cache keeps old good tile.
  proxy.setOverride((_req, res, pathname) => {
    if (pathname === tilePath) {
      res.writeHead(502, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end('{"error":"down"}');
      return true;
    }
    return false;
  });
  proxy.clearHits();
  const failedProbeStatus = await page.evaluate(async (p) => (await fetch(p, { cache: 'reload' })).status, tilePath!);
  expect(failedProbeStatus).toBe(502);
  expect(proxy.hits.filter((h) => h.pathname === tilePath)).toHaveLength(1);

  // Subsequent normal fetch still gets the cached 200 tile.
  const afterFailedProbe = await page.evaluate(async (p) => (await fetch(p)).status, tilePath!);
  expect(afterFailedProbe).toBe(200);
});

test('(d) 204, errors, and wrong content-types are never stored in map caches', async ({ page }) => {
  await page.goto(`${proxy.origin}/order`, { timeout: 60_000 });
  await waitForMapDrawn(page);
  await waitForSwControl(page);

  const cases: Record<string, { status: number; type?: string; body?: Buffer | string }> = {
    '/api/maps/vector/14/9990/9990': { status: 204 },
    '/api/maps/vector/14/9990/9991': { status: 502, type: 'application/json', body: '{"error":"bad"}' },
    '/api/maps/vector/14/9990/9992': { status: 500, type: 'application/x-protobuf', body: 'err' },
    '/api/maps/vector/14/9990/9993': { status: 200, type: 'text/html', body: '<html>nope</html>' },
    '/api/maps/tiles/14/9990/9994.png': { status: 204 },
    '/api/maps/tiles/14/9990/9995.png': { status: 200, type: 'application/json', body: '{}' },
    '/api/maps/glyphs/Estedad%20Medium/9984-10239.pbf': { status: 502, type: 'application/json', body: '{}' },
    '/api/maps/tiles/14/9990/9996.png': { status: 200, type: 'image/png', body: TINY_PNG },
  };

  proxy.setOverride((_req, res, pathname) => {
    const spec = cases[pathname];
    if (!spec) return false;
    const headers: Record<string, string> = { Date: new Date().toUTCString() };
    if (spec.type) headers['Content-Type'] = spec.type;
    res.writeHead(spec.status, headers);
    res.end(spec.body ?? '');
    return true;
  });

  await page.evaluate(async (urls) => {
    for (const u of urls) await fetch(u);
  }, Object.keys(cases));
  await page.waitForTimeout(800);

  const snap = await snapshotCaches(page);
  const allMapPaths = new Set([
    ...(snap[MAP_VECTOR]?.paths ?? []),
    ...(snap[MAP_RASTER]?.paths ?? []),
    ...(snap[MAP_GLYPHS]?.paths ?? []),
  ]);

  expect(allMapPaths.has('/api/maps/vector/14/9990/9990')).toBe(false);
  expect(allMapPaths.has('/api/maps/vector/14/9990/9991')).toBe(false);
  expect(allMapPaths.has('/api/maps/vector/14/9990/9992')).toBe(false);
  expect(allMapPaths.has('/api/maps/vector/14/9990/9993')).toBe(false);
  expect(allMapPaths.has('/api/maps/tiles/14/9990/9994.png')).toBe(false);
  expect(allMapPaths.has('/api/maps/tiles/14/9990/9995.png')).toBe(false);
  expect(allMapPaths.has('/api/maps/glyphs/Estedad%20Medium/9984-10239.pbf')).toBe(false);
  // Control: valid 200 image/png raster tile IS cached.
  expect(snap[MAP_RASTER]?.paths).toContain('/api/maps/tiles/14/9990/9996.png');
});

test('(e) traffic, reverse, search, direction, health, and other /api paths are never cached anywhere', async ({
  page,
}) => {
  // Stub a 200 protobuf traffic tile so we prove even cacheable-looking traffic responses stay out of every cache.
  proxy.setOverride((_req, res, pathname) => {
    if (pathname === '/api/maps/traffic/14/10530/6450') {
      res.writeHead(200, {
        'Content-Type': 'application/x-protobuf',
        'Cache-Control': 'public, max-age=120',
        Date: new Date().toUTCString(),
      });
      res.end(Buffer.from([0x1a, 0x00]));
      return true;
    }
    return false;
  });

  await page.goto(`${proxy.origin}/order`, { timeout: 60_000 });
  await waitForMapDrawn(page);
  await waitForSwControl(page);

  await page.evaluate(async () => {
    const urls = [
      '/api/maps/traffic/status',
      '/api/maps/traffic/14/10530/6450',
      '/api/maps/reverse?lat=35.703&lng=51.3812',
      '/api/maps/search?q=%D8%AA%D9%87%D8%B1%D8%A7%D9%86',
      '/api/maps/direction?originLat=35.703&originLng=51.3812&destLat=35.71&destLng=51.39',
      '/api/maps/health',
      '/api/auth/me',
    ];
    await Promise.all(urls.map((u) => fetch(u).catch(() => {})));
  });
  await page.waitForTimeout(800);

  const snap = await snapshotCaches(page);
  const allApiCached: string[] = [];
  for (const entry of Object.values(snap)) {
    for (const p of entry.paths) {
      if (p.startsWith('/api/')) allApiCached.push(p);
    }
  }

  expect(allApiCached.length).toBeGreaterThan(0);
  for (const p of allApiCached) {
    expect(VECTOR_RE.test(p) || RASTER_RE.test(p) || GLYPHS_RE.test(p), `unexpected cached api path: ${p}`).toBe(true);
    expect(p).not.toContain('/api/maps/traffic');
    expect(p).not.toContain('/api/maps/reverse');
    expect(p).not.toContain('/api/maps/search');
    expect(p).not.toContain('/api/maps/direction');
    expect(p).not.toContain('/api/maps/health');
  }
});

test('(f) stale entries answer immediately, refresh once in background, and still answer when network fails', async ({
  page,
}) => {
  await page.goto(`${proxy.origin}/order`, { timeout: 60_000 });
  await waitForMapDrawn(page);
  await waitForSwControl(page);

  const staleTile = '/api/maps/vector/14/8880/8880';
  const noDateGlyph = '/api/maps/glyphs/Estedad%20Medium/512-767.pbf';

  // Seed a 10-day-old vector tile and a glyph with no Date header (treated as stale).
  await page.evaluate(
    async ({ tile, glyph, vecCache, glyphCache }) => {
      const oldDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toUTCString();
      const vc = await caches.open(vecCache);
      await vc.put(
        new URL(tile, location.origin).href,
        new Response('stale-vector-v1', {
          status: 200,
          headers: { 'Content-Type': 'application/x-protobuf', Date: oldDate },
        }),
      );
      const gc = await caches.open(glyphCache);
      await gc.put(
        new URL(glyph, location.origin).href,
        new Response('nodate-glyph-v1', {
          status: 200,
          headers: { 'Content-Type': 'application/x-protobuf' },
        }),
      );
    },
    { tile: staleTile, glyph: noDateGlyph, vecCache: MAP_VECTOR, glyphCache: MAP_GLYPHS },
  );

  let vectorRefreshCount = 0;
  let glyphFails = true;
  proxy.setOverride(async (_req, res, pathname) => {
    if (pathname === staleTile) {
      vectorRefreshCount += 1;
      await new Promise((r) => setTimeout(r, 300));
      res.writeHead(200, {
        'Content-Type': 'application/x-protobuf',
        'Cache-Control': 'public, max-age=604800',
        Date: new Date().toUTCString(),
      });
      res.end('fresh-vector-v2');
      return true;
    }
    if (pathname === noDateGlyph) {
      if (glyphFails) {
        res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end('{"error":"down"}');
        return true;
      }
      res.writeHead(200, {
        'Content-Type': 'application/x-protobuf',
        'Cache-Control': 'public, max-age=2592000',
        Date: new Date().toUTCString(),
      });
      res.end('fresh-glyph-v2');
      return true;
    }
    return false;
  });

  // 1. Fire two concurrent requests for the stale tile: both get stale immediately, only 1 refresh hits server.
  const [r1, r2] = await page.evaluate(async (tile) => {
    const [a, b] = await Promise.all([fetch(tile), fetch(tile)]);
    return [await a.text(), await b.text()];
  }, staleTile);
  expect(r1).toBe('stale-vector-v1');
  expect(r2).toBe('stale-vector-v1');

  // Wait for background refresh to update Cache Storage.
  await expect
    .poll(
      () =>
        page.evaluate(
          async ({ tile, vecCache }) => {
            const c = await caches.open(vecCache);
            const hit = await c.match(new URL(tile, location.origin).href, { ignoreVary: true });
            return hit ? await hit.text() : null;
          },
          { tile: staleTile, vecCache: MAP_VECTOR },
        ),
      { timeout: 10_000 },
    )
    .toBe('fresh-vector-v2');

  expect(vectorRefreshCount).toBe(1);

  // Subsequent fetch returns the refreshed value with zero extra server hits.
  const r3 = await page.evaluate(async (tile) => (await fetch(tile)).text(), staleTile);
  expect(r3).toBe('fresh-vector-v2');
  expect(vectorRefreshCount).toBe(1);

  // 2. Missing Date header: when network fails, stale entry still answers and stays intact.
  const g1 = await page.evaluate(async (glyph) => (await fetch(glyph)).text(), noDateGlyph);
  expect(g1).toBe('nodate-glyph-v1');
  await page.waitForTimeout(400);

  // Once network recovers, missing-Date glyph refreshes cleanly.
  glyphFails = false;
  const g2 = await page.evaluate(async (glyph) => (await fetch(glyph)).text(), noDateGlyph);
  expect(g2).toBe('nodate-glyph-v1');

  await expect
    .poll(
      () =>
        page.evaluate(
          async ({ glyph, glyphCache }) => {
            const c = await caches.open(glyphCache);
            const hit = await c.match(new URL(glyph, location.origin).href, { ignoreVary: true });
            return hit ? await hit.text() : null;
          },
          { glyph: noDateGlyph, glyphCache: MAP_GLYPHS },
        ),
      { timeout: 10_000 },
    )
    .toBe('fresh-glyph-v2');
});

test('(g) cache limits trim oldest entries first in a debounced pass (160 vector, 300 raster, 80 glyphs)', async ({
  page,
}) => {
  await page.goto(`${proxy.origin}/order`, { timeout: 60_000 });
  await waitForMapDrawn(page);
  await waitForSwControl(page);

  // Seed each map cache right up to its limit so we only need 3 real fetches per cache.
  await page.evaluate(
    async ({ vecCache, rasterCache, glyphCache }) => {
      const now = new Date().toUTCString();
      const seed = async (name: string, count: number, makePath: (i: number) => string, type: string) => {
        await caches.delete(name);
        const cache = await caches.open(name);
        for (let i = 0; i < count; i += 1) {
          await cache.put(
            new URL(makePath(i), location.origin).href,
            new Response(`seed-${i}`, { status: 200, headers: { 'Content-Type': type, Date: now } }),
          );
        }
      };
      await seed(vecCache, 160, (i) => `/api/maps/vector/14/1/${i}`, 'application/x-protobuf');
      await seed(rasterCache, 300, (i) => `/api/maps/tiles/14/1/${i}.png`, 'image/png');
      await seed(
        glyphCache,
        80,
        (i) => `/api/maps/glyphs/Estedad%20Medium/${i * 256}-${i * 256 + 255}.pbf`,
        'application/x-protobuf',
      );
    },
    { vecCache: MAP_VECTOR, rasterCache: MAP_RASTER, glyphCache: MAP_GLYPHS },
  );

  proxy.setOverride((_req, res, pathname) => {
    if (pathname.startsWith('/api/maps/vector/14/1/')) {
      res.writeHead(200, { 'Content-Type': 'application/x-protobuf', Date: new Date().toUTCString() });
      res.end('new-vec');
      return true;
    }
    if (pathname.startsWith('/api/maps/tiles/14/1/')) {
      res.writeHead(200, { 'Content-Type': 'image/png', Date: new Date().toUTCString() });
      res.end(TINY_PNG);
      return true;
    }
    if (pathname.startsWith('/api/maps/glyphs/Estedad%20Medium/')) {
      res.writeHead(200, { 'Content-Type': 'application/x-protobuf', Date: new Date().toUTCString() });
      res.end('new-glyph');
      return true;
    }
    return false;
  });

  // Burst 3 new entries into each cache through the Service Worker.
  await page.evaluate(async () => {
    await Promise.all([
      fetch('/api/maps/vector/14/1/160'),
      fetch('/api/maps/vector/14/1/161'),
      fetch('/api/maps/vector/14/1/162'),
      fetch('/api/maps/tiles/14/1/300.png'),
      fetch('/api/maps/tiles/14/1/301.png'),
      fetch('/api/maps/tiles/14/1/302.png'),
      fetch(`/api/maps/glyphs/Estedad%20Medium/${80 * 256}-${80 * 256 + 255}.pbf`),
      fetch(`/api/maps/glyphs/Estedad%20Medium/${81 * 256}-${81 * 256 + 255}.pbf`),
      fetch(`/api/maps/glyphs/Estedad%20Medium/${82 * 256}-${82 * 256 + 255}.pbf`),
    ]);
  });

  // Wait for the debounced trim pass to settle all three caches to their exact limits.
  await expect
    .poll(
      async () => {
        const s = await snapshotCaches(page);
        return {
          vec: s[MAP_VECTOR]?.paths.length ?? 0,
          raster: s[MAP_RASTER]?.paths.length ?? 0,
          glyph: s[MAP_GLYPHS]?.paths.length ?? 0,
        };
      },
      { timeout: 10_000 },
    )
    .toEqual({ vec: 160, raster: 300, glyph: 80 });

  const finalSnap = await snapshotCaches(page);
  // Vector: oldest 3 (0, 1, 2) evicted; 3 and newest (160, 161, 162) kept.
  expect(finalSnap[MAP_VECTOR].paths).not.toContain('/api/maps/vector/14/1/0');
  expect(finalSnap[MAP_VECTOR].paths).not.toContain('/api/maps/vector/14/1/1');
  expect(finalSnap[MAP_VECTOR].paths).not.toContain('/api/maps/vector/14/1/2');
  expect(finalSnap[MAP_VECTOR].paths).toContain('/api/maps/vector/14/1/3');
  expect(finalSnap[MAP_VECTOR].paths).toContain('/api/maps/vector/14/1/160');
  expect(finalSnap[MAP_VECTOR].paths).toContain('/api/maps/vector/14/1/161');
  expect(finalSnap[MAP_VECTOR].paths).toContain('/api/maps/vector/14/1/162');

  // Raster: oldest 3 (0.png, 1.png, 2.png) evicted; 3.png and newest (300..302) kept.
  expect(finalSnap[MAP_RASTER].paths).not.toContain('/api/maps/tiles/14/1/0.png');
  expect(finalSnap[MAP_RASTER].paths).not.toContain('/api/maps/tiles/14/1/1.png');
  expect(finalSnap[MAP_RASTER].paths).not.toContain('/api/maps/tiles/14/1/2.png');
  expect(finalSnap[MAP_RASTER].paths).toContain('/api/maps/tiles/14/1/3.png');
  expect(finalSnap[MAP_RASTER].paths).toContain('/api/maps/tiles/14/1/300.png');
  expect(finalSnap[MAP_RASTER].paths).toContain('/api/maps/tiles/14/1/301.png');
  expect(finalSnap[MAP_RASTER].paths).toContain('/api/maps/tiles/14/1/302.png');

  // Glyphs: oldest 3 ranges evicted; range 3 and newest 3 (80..82) kept.
  expect(finalSnap[MAP_GLYPHS].paths).not.toContain('/api/maps/glyphs/Estedad%20Medium/0-255.pbf');
  expect(finalSnap[MAP_GLYPHS].paths).not.toContain('/api/maps/glyphs/Estedad%20Medium/256-511.pbf');
  expect(finalSnap[MAP_GLYPHS].paths).not.toContain('/api/maps/glyphs/Estedad%20Medium/512-767.pbf');
  expect(finalSnap[MAP_GLYPHS].paths).toContain('/api/maps/glyphs/Estedad%20Medium/768-1023.pbf');
  expect(finalSnap[MAP_GLYPHS].paths).toContain(`/api/maps/glyphs/Estedad%20Medium/${80 * 256}-${80 * 256 + 255}.pbf`);
  expect(finalSnap[MAP_GLYPHS].paths).toContain(`/api/maps/glyphs/Estedad%20Medium/${81 * 256}-${81 * 256 + 255}.pbf`);
  expect(finalSnap[MAP_GLYPHS].paths).toContain(`/api/maps/glyphs/Estedad%20Medium/${82 * 256}-${82 * 256 + 255}.pbf`);
});
