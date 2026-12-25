// Run: node --experimental-strip-types --test src/lib/maps/server/traffic.test.ts
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createRequire, registerHooks } from 'node:module';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { gunzipSync } from 'node:zlib';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('@/')) {
      return next(new URL(`../../../${specifier.slice(2)}.ts`, import.meta.url).href, context);
    }
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && !/\.[a-z]+$/i.test(specifier)) {
      return next(`${specifier}.ts`, context);
    }
    return next(specifier, context);
  },
});

const { createTrafficProxy, TRAFFIC_ATTRIBUTION, trafficTileResponse } = await import('./traffic.ts');
const { GET: getTrafficTileRoute } = await import('../../../app/api/maps/traffic/[z]/[x]/[y]/route.ts');
const { GET: getTrafficStatusRoute } = await import('../../../app/api/maps/traffic/status/route.ts');

const require = createRequire(import.meta.url);
const stubModulePath = path.resolve(import.meta.dirname, '../../../../../../scripts/staging/stub-traffic.js');
const { createStubTrafficServer, encodeTrafficTile } = require(stubModulePath) as {
  createStubTrafficServer: () => ReturnType<typeof createServer>;
  encodeTrafficTile: (z: number, x: number, y: number) => Buffer;
};

const TEHRAN = { z: 12, x: 2632, y: 1613 };
const TEHRAN_2 = { z: 12, x: 2633, y: 1613 };
const TEHRAN_3 = { z: 12, x: 2634, y: 1613 };
const LONDON = { z: 12, x: 2047, y: 1362 };

const stubServer = createStubTrafficServer();
let stubBase = '';

before(async () => {
  await new Promise<void>((done) => stubServer.listen(0, '127.0.0.1', done));
  stubBase = `http://127.0.0.1:${(stubServer.address() as AddressInfo).port}`;
});

after(() => {
  stubServer.closeAllConnections();
  stubServer.close();
});

test('status reports unavailable without a key and never calls upstream', async () => {
  let called = 0;
  const proxy = createTrafficProxy({
    getKey: () => '',
    getUrlTemplate: () => `${stubBase}/traffic/{z}/{x}/{y}/sdk`,
    fetchImpl: async (...args) => {
      called += 1;
      return fetch(...args);
    },
  });

  assert.deepEqual(proxy.status(), { available: false, attribution: TRAFFIC_ATTRIBUTION });
  assert.deepEqual(await proxy.getTile(TEHRAN), { kind: 'unavailable' });
  assert.equal(called, 0);
});

test('out-of-region and over-zoom tiles return empty without hitting upstream', async () => {
  let called = 0;
  const proxy = createTrafficProxy({
    getKey: () => 'test-key',
    getUrlTemplate: () => `${stubBase}/traffic/{z}/{x}/{y}/sdk`,
    fetchImpl: async (...args) => {
      called += 1;
      return fetch(...args);
    },
  });

  assert.deepEqual(await proxy.getTile(LONDON), { kind: 'empty' });
  assert.deepEqual(await proxy.getTile({ z: 15, x: 21056, y: 12904 }), { kind: 'empty' });
  assert.equal(called, 0);
});

test('fetches MVT from stub, caches for 120s, and single-flights concurrent misses', async () => {
  let nowMs = Date.UTC(2026, 0, 1, 10, 0, 0);
  let calls = 0;
  const proxy = createTrafficProxy({
    getKey: () => 'valid-key',
    getUrlTemplate: () => `${stubBase}/traffic/{z}/{x}/{y}/sdk`,
    now: () => nowMs,
    fetchImpl: async (input, init) => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 15));
      return fetch(input, init);
    },
  });

  assert.deepEqual(proxy.status(), { available: true, attribution: 'نشان' });

  // 5 concurrent requests share one upstream fetch.
  const results = await Promise.all(Array.from({ length: 5 }, () => proxy.getTile(TEHRAN)));
  assert.equal(calls, 1);
  for (const r of results) {
    assert.equal(r.kind, 'tile');
    const raw = gunzipSync(r.body.bytes);
    assert.ok(raw.includes(Buffer.from('iran_traffic')), 'MVT must include iran_traffic layer');
    assert.ok(raw.includes(Buffer.from('motorway')), 'MVT must include highway tags');
  }

  // Response helper negotiates gzip and enforces 120s max-age.
  const first = results[0];
  assert.equal(first.kind, 'tile');
  const gzRes = trafficTileResponse(new Request('http://localhost/t', { headers: { 'accept-encoding': 'gzip' } }), first.body);
  assert.equal(gzRes.headers.get('content-encoding'), 'gzip');
  assert.equal(gzRes.headers.get('cache-control'), 'public, max-age=120');
  const plainRes = trafficTileResponse(new Request('http://localhost/t'), first.body);
  assert.equal(plainRes.headers.get('content-encoding'), null);
  assert.deepEqual(Buffer.from(await plainRes.arrayBuffer()), encodeTrafficTile(TEHRAN.z, TEHRAN.x, TEHRAN.y));

  // Cached for 120s, then re-fetched on expiry.
  nowMs += 119_000;
  await proxy.getTile(TEHRAN);
  assert.equal(calls, 1);
  nowMs += 2_000;
  await proxy.getTile(TEHRAN);
  assert.equal(calls, 2);
});

test('204 and 404 upstream responses are cached as empty tiles and keep status available', async () => {
  let calls = 0;
  const proxy = createTrafficProxy({
    getKey: () => 'empty',
    getUrlTemplate: () => `${stubBase}/traffic/{z}/{x}/{y}/sdk`,
    fetchImpl: async (input, init) => {
      calls += 1;
      return fetch(input, init);
    },
  });

  assert.deepEqual(await proxy.getTile(TEHRAN), { kind: 'empty' });
  assert.deepEqual(await proxy.getTile(TEHRAN), { kind: 'empty' });
  assert.equal(calls, 1);
  assert.equal(proxy.status().available, true);
});

test('481 quota and 480 key errors mark unavailable for 5 minutes then retry', async () => {
  let nowMs = Date.UTC(2026, 0, 1, 10, 0, 0);
  let activeKey = 'quota';
  let calls = 0;
  const proxy = createTrafficProxy({
    getKey: () => activeKey,
    getUrlTemplate: () => `${stubBase}/traffic/{z}/{x}/{y}/sdk`,
    now: () => nowMs,
    fetchImpl: async (input, init) => {
      calls += 1;
      return fetch(input, init);
    },
  });

  assert.deepEqual(await proxy.getTile(TEHRAN), { kind: 'unavailable' });
  assert.equal(calls, 1);
  assert.deepEqual(proxy.status(), { available: false, attribution: 'نشان' });

  // During 5-minute cooldown, upstream is not called.
  nowMs += 4 * 60_000;
  assert.equal(proxy.status().available, false);
  assert.deepEqual(await proxy.getTile(TEHRAN), { kind: 'unavailable' });
  assert.equal(calls, 1);

  // After 5 minutes, proxy retries and recovers when key is valid.
  nowMs += 61_000;
  activeKey = 'valid-key';
  assert.equal(proxy.status().available, true);
  const recovered = await proxy.getTile(TEHRAN);
  assert.equal(recovered.kind, 'tile');
  assert.equal(calls, 2);

  // 480 key error also trips 5-minute cooldown immediately.
  activeKey = 'invalid';
  assert.deepEqual(await proxy.getTile(TEHRAN_2), { kind: 'unavailable' });
  assert.equal(proxy.status().available, false);
});

test('repeated failures (5xx, bad type, size limit, timeout) trip 5-minute cooldown without leaking key', async () => {
  const secret = 'SUPER-SECRET-NESHAN-KEY-987654';
  const badServer = createServer((req, res) => {
    if (req.url?.includes('/big')) return void res.writeHead(200, { 'content-type': 'application/x-protobuf' }).end(Buffer.alloc(4096));
    if (req.url?.includes('/json')) return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ key: secret }));
    if (req.url?.includes('/slow')) return;
    res.writeHead(500).end(secret);
  });
  await new Promise<void>((done) => badServer.listen(0, '127.0.0.1', done));
  const badBase = `http://127.0.0.1:${(badServer.address() as AddressInfo).port}`;

  try {
    let nowMs = Date.UTC(2026, 0, 1, 10, 0, 0);
    let mode = '/big';
    const proxy = createTrafficProxy({
      getKey: () => secret,
      getUrlTemplate: () => `${badBase}${mode}/{z}/{x}/{y}?key={key}`,
      now: () => nowMs,
      maxBytes: 512,
      timeoutMs: 80,
    });

    // 1st failure: oversized body
    assert.deepEqual(await proxy.getTile(TEHRAN), { kind: 'unavailable' });
    assert.equal(proxy.status().available, true);
    // 2nd failure: wrong content type (JSON)
    mode = '/json';
    assert.deepEqual(await proxy.getTile(TEHRAN_2), { kind: 'unavailable' });
    assert.equal(proxy.status().available, true);
    // 3rd failure: timeout -> trips 5-minute cooldown
    mode = '/slow';
    assert.deepEqual(await proxy.getTile(TEHRAN_3), { kind: 'unavailable' });
    assert.equal(proxy.status().available, false);

    // Status and metrics never leak the secret key.
    assert.ok(!JSON.stringify(proxy.status()).includes(secret));
    assert.ok(!JSON.stringify(proxy.metrics()).includes(secret));

    // After 5 minutes, becomes available again.
    nowMs += 5 * 60_000 + 1;
    assert.equal(proxy.status().available, true);
  } finally {
    badServer.closeAllConnections();
    badServer.close();
  }
});

test('caps per-tile upstream requests at 2 per 120s window and enforces daily cap with UTC rollover', async () => {
  let nowMs = Date.UTC(2026, 0, 1, 23, 59, 0);
  let calls = 0;
  // Tiny cache (1 byte) forces eviction so every request would otherwise hit upstream.
  const proxy = createTrafficProxy({
    getKey: () => 'valid-key',
    getUrlTemplate: () => `${stubBase}/traffic/{z}/{x}/{y}/sdk`,
    getDailyMax: () => 3,
    now: () => nowMs,
    cacheBytes: 1,
    fetchImpl: async (input, init) => {
      calls += 1;
      return fetch(input, init);
    },
  });

  // Same tile: allowed twice within 120s, 3rd attempt blocked without calling upstream.
  assert.equal((await proxy.getTile(TEHRAN)).kind, 'tile');
  assert.equal((await proxy.getTile(TEHRAN)).kind, 'tile');
  assert.equal((await proxy.getTile(TEHRAN)).kind, 'unavailable');
  assert.equal(calls, 2);

  // Different tile consumes the 3rd and final daily request.
  assert.equal((await proxy.getTile(TEHRAN_2)).kind, 'tile');
  assert.equal(calls, 3);
  assert.equal(proxy.status().available, false);
  assert.equal((await proxy.getTile(TEHRAN_3)).kind, 'unavailable');
  assert.equal(calls, 3);

  // Roll over to next UTC day (and past 120s window): daily quota and tile window reset.
  nowMs += 3 * 60_000;
  assert.equal(proxy.status().available, true);
  assert.equal((await proxy.getTile(TEHRAN)).kind, 'tile');
  assert.equal(calls, 4);
});

test('traffic API routes validate zoom/region and report attribution', async () => {
  const prevKey = process.env.NESHAN_TRAFFIC_KEY;
  delete process.env.NESHAN_TRAFFIC_KEY;
  try {
    const statusRes = getTrafficStatusRoute();
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await statusRes.json(), { available: false, attribution: 'نشان' });

    const overZoom = await getTrafficTileRoute(new Request('http://localhost/'), {
      params: Promise.resolve({ z: '15', x: '0', y: '0' }),
    });
    assert.equal(overZoom.status, 400);

    const outOfRegion = await getTrafficTileRoute(new Request('http://localhost/'), {
      params: Promise.resolve({ z: '12', x: '2047', y: '1362' }),
    });
    assert.equal(outOfRegion.status, 204);

    const noKeyTehran = await getTrafficTileRoute(new Request('http://localhost/'), {
      params: Promise.resolve({ z: '12', x: '2632', y: '1613' }),
    });
    assert.equal(noKeyTehran.status, 503);
  } finally {
    if (prevKey !== undefined) process.env.NESHAN_TRAFFIC_KEY = prevKey;
  }
});
