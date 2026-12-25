// Run: node --experimental-strip-types --test src/lib/maps/server/proxy-core.test.ts
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import {
  Breaker,
  ByteCache,
  fetchBytes,
  inIranServiceArea,
  inRegion,
  limiter,
  parseGlyphs,
  parseTile,
  UpstreamError,
} from './proxy-core.ts';
import { clusterPoints } from '../cluster.ts';
import { monitorTiles } from '../monitor.ts';

const server = createServer((req, res) => {
  if (req.url === '/slow') return;
  if (req.url === '/big') return void res.writeHead(200, { 'content-type': 'image/png' }).end(Buffer.alloc(4096));
  if (req.url === '/html') return void res.writeHead(200, { 'content-type': 'text/html' }).end('<p>');
  if (req.url === '/429') return void res.writeHead(429, { 'content-type': 'image/png' }).end('x');
  res.writeHead(200, { 'content-type': 'image/png' }).end('tile');
});
let base = '';
before(async () => {
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  server.closeAllConnections();
  server.close();
});

test('tile numbers are strictly bounded', () => {
  assert.deepEqual(parseTile('12', '2632', '1613', 14), { z: 12, x: 2632, y: 1613 });
  for (const bad of [['15', '0', '0'], ['2', '4', '0'], ['2', '0', '4'], ['1', '-1', '0'], ['1', '01', '0'], ['1', '1e1', '0'], ['..', '0', '0']]) {
    assert.equal(parseTile(bad[0], bad[1], bad[2], 14), null, bad.join('/'));
  }
});

test('detail is limited to the region the app covers', () => {
  assert.equal(inRegion({ z: 12, x: 2632, y: 1613 }), true); // Tehran
  assert.equal(inRegion({ z: 12, x: 2645, y: 1700 }), true); // Shiraz
  assert.equal(inRegion({ z: 12, x: 2047, y: 1362 }), false); // London
  assert.equal(inRegion({ z: 3, x: 0, y: 0 }), true);
  assert.equal(inIranServiceArea({ z: 12, x: 2632, y: 1613 }), true); // Tehran
  assert.equal(inIranServiceArea({ z: 7, x: 82, y: 50 }), true); // Tehran z7
  assert.equal(inIranServiceArea({ z: 7, x: 63, y: 42 }), false); // London z7
  assert.equal(inIranServiceArea({ z: 3, x: 0, y: 0 }), false); // Pacific z3
});

test('only known fonts and aligned ranges', () => {
  assert.equal(parseGlyphs('Noto Sans Regular', '1536-1791.pbf'), '1536-1791');
  assert.equal(parseGlyphs('Noto Sans Regular', '65280-65535.pbf'), '65280-65535');
  assert.equal(parseGlyphs('Estedad Medium', '0-255.pbf'), '0-255');
  assert.equal(parseGlyphs('Estedad Bold', '65024-65279.pbf'), '65024-65279');
  for (const [font, file] of [
    ['../x', '0-255.pbf'],
    ['Estedad Regular', '0-255.pbf'],
    ['Arial', '0-255.pbf'],
    ['Estedad Medium', '1-256.pbf'],
    ['Noto Sans Bold', '1-256.pbf'],
    ['Noto Sans Bold', '0-511.pbf'],
    ['Noto Sans Bold', '65536-65791.pbf'],
  ]) {
    assert.equal(parseGlyphs(font, file), null, `${font} ${file}`);
  }
});

test('upstream answers are checked for type, size, status and time', async () => {
  assert.equal(new TextDecoder().decode((await fetchBytes(`${base}/ok`, /^image\//)).bytes), 'tile');
  await assert.rejects(fetchBytes(`${base}/html`, /^image\//), UpstreamError);
  await assert.rejects(fetchBytes(`${base}/429`, /^image\//), (e: UpstreamError) => e.status === 429);
  await assert.rejects(fetchBytes(`${base}/big`, /^image\//, 1000, 1024), /too large/);
  await assert.rejects(fetchBytes(`${base}/slow`, /^image\//, 100), { name: 'TimeoutError' });
});

test('the cache stays within its size and keeps expired entries as stale', () => {
  const cache = new ByteCache(10);
  const body = (n: number) => ({ bytes: new Uint8Array(n), type: 'x' });
  cache.put('a', body(4), 1000);
  cache.put('b', body(4), -1);
  assert.equal(cache.get('b')?.fresh, false);
  cache.get('a');
  cache.put('c', body(4), 1000);
  assert.equal(cache.get('b'), null, 'least recently used goes first');
  assert.ok(cache.bytes <= 10);
  cache.put('huge', body(11), 1000);
  assert.equal(cache.get('huge'), null);
});

test('breaker opens on a refusal or repeated failures', () => {
  const refused = new Breaker();
  refused.fail(429);
  assert.equal(refused.open, true);
  const flaky = new Breaker();
  for (let i = 0; i < 4; i += 1) flaky.fail(500);
  assert.equal(flaky.open, false);
  flaky.fail(500);
  assert.equal(flaky.open, true);
  flaky.succeed();
  assert.equal(flaky.state().available, true);
});

test('limiter never exceeds its width', async () => {
  const run = limiter(2);
  let active = 0;
  let peak = 0;
  await Promise.all(
    Array.from({ length: 8 }, () =>
      run(async () => {
        peak = Math.max(peak, (active += 1));
        await new Promise((r) => setTimeout(r, 5));
        active -= 1;
      }),
    ),
  );
  assert.equal(peak, 2);
});

test('base map fails over on silence or piled-up errors, not one bad tile', async () => {
  let fails = 0;
  const silent = monitorTiles(() => (fails += 1), 20);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(fails, 1);
  silent.stop();

  const healthy = monitorTiles(() => (fails += 1), 20);
  healthy.ok();
  healthy.error();
  for (let i = 0; i < 20; i += 1) healthy.ok();
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(fails, 1);
  for (let i = 0; i < 6; i += 1) healthy.error();
  assert.equal(fails, 2);

  const dead = monitorTiles(() => (fails += 1), 10_000);
  for (let i = 0; i < 3; i += 1) dead.error();
  assert.equal(fails, 3);
});

test('couriers cluster only while they overlap on screen', () => {
  const at = (key: string, lat: number, lng: number) => ({ key, lat, lng });
  const points = [at('a', 35.7, 51.4), at('b', 35.7005, 51.4005), at('c', 35.75, 51.45)];
  const far = clusterPoints(points, 11);
  assert.deepEqual(far.map((c) => c.members.map((m) => m.key)), [['a', 'b'], ['c']]);
  assert.equal(clusterPoints(points, 17).length, 3);
  assert.ok(Math.abs(far[0].lat - 35.70025) < 1e-9);
  const many = Array.from({ length: 2000 }, (_, i) => at(String(i), 35.6 + (i % 50) * 0.004, 51.2 + Math.floor(i / 50) * 0.005));
  const started = performance.now();
  const clusters = clusterPoints(many, 12);
  assert.ok(performance.now() - started < 200);
  assert.equal(clusters.reduce((n, c) => n + c.members.length, 0), 2000);
});

test('a map with no size does not count as a failed tile source', async () => {
  let fails = 0;
  let idle = true;
  const monitor = monitorTiles(() => (fails += 1), 15, () => idle);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(fails, 0);
  idle = false;
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(fails, 1);
  monitor.stop();
});
