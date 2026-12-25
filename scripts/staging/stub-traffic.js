// Local synthetic traffic vector tile stub (Neshan iran_traffic MVT schema).
// Staging tests only — never called in production.
// Usage: node scripts/staging/stub-traffic.js [port]
'use strict';

const http = require('node:http');

// Minimal Mapbox Vector Tile v2 protobuf encoder.
function encodeVarint(n) {
  let v = BigInt(n);
  if (v < 0n) v &= (1n << 64n) - 1n;
  const out = [];
  do {
    let b = Number(v & 0x7fn);
    v >>= 7n;
    if (v !== 0n) b |= 0x80;
    out.push(b);
  } while (v !== 0n);
  return Buffer.from(out);
}

function zigzag(n) {
  return (n << 1) ^ (n >> 31);
}

function fieldVarint(field, value) {
  return Buffer.concat([encodeVarint((field << 3) | 0), encodeVarint(value)]);
}

function fieldBytes(field, buf) {
  return Buffer.concat([encodeVarint((field << 3) | 2), encodeVarint(buf.length), buf]);
}

function fieldPackedVarint(field, values) {
  const payload = Buffer.concat(values.map((v) => encodeVarint(v)));
  return fieldBytes(field, payload);
}

function encodeValue(val) {
  if (typeof val === 'string') return fieldBytes(1, Buffer.from(val, 'utf8'));
  if (typeof val === 'number') return fieldVarint(4, val); // int_value
  throw new TypeError(`unsupported value ${typeof val}`);
}

/** Encodes a LINESTRING in tile coordinates [0..4096] per MVT v2 spec. */
function encodeLineGeometry(points) {
  const cmds = [];
  let cx = 0;
  let cy = 0;
  // MoveTo(1), count=1
  cmds.push((1 & 0x7) | (1 << 3));
  cmds.push(zigzag(points[0][0] - cx));
  cmds.push(zigzag(points[0][1] - cy));
  cx = points[0][0];
  cy = points[0][1];
  // LineTo(2), count=points.length-1
  const count = points.length - 1;
  cmds.push((2 & 0x7) | (count << 3));
  for (let i = 1; i < points.length; i += 1) {
    cmds.push(zigzag(points[i][0] - cx));
    cmds.push(zigzag(points[i][1] - cy));
    cx = points[i][0];
    cy = points[i][1];
  }
  return cmds;
}

/**
 * Generates a valid Mapbox Vector Tile matching Neshan's iran_traffic schema
 * (source-layer "iran_traffic", line features with "highway" and "traffic" 1..4).
 */
function encodeTrafficTile(z, x, y) {
  const keys = ['highway', 'traffic'];
  const values = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 1, 2, 3, 4];
  const valIndex = new Map(values.map((v, i) => [v, i]));

  // Slight tile-seeded traffic variation so adjacent tiles look distinct.
  const seed = (z + x + y) & 3;
  const level = (offset) => ((seed + offset) % 4) + 1;

  const specs = [
    { id: 1, highway: 'motorway', traffic: level(0), pts: [[256, 768], [2048, 896], [3840, 768]] },
    { id: 2, highway: 'trunk', traffic: level(1), pts: [[512, 3584], [2048, 2048], [3584, 512]] },
    { id: 3, highway: 'primary', traffic: level(2), pts: [[384, 2176], [2048, 2176], [3712, 2304]] },
    { id: 4, highway: 'secondary', traffic: level(3), pts: [[1280, 384], [1408, 2048], [1280, 3712]] },
    { id: 5, highway: 'tertiary', traffic: level(1), pts: [[2688, 640], [2816, 2048], [2688, 3456]] },
  ];

  const features = specs.map((spec) =>
    Buffer.concat([
      fieldVarint(1, spec.id),
      fieldPackedVarint(2, [0, valIndex.get(spec.highway), 1, valIndex.get(spec.traffic)]),
      fieldVarint(3, 2), // GeomType.LINESTRING = 2
      fieldPackedVarint(4, encodeLineGeometry(spec.pts)),
    ]),
  );

  const layer = Buffer.concat([
    fieldVarint(15, 2), // version = 2
    fieldBytes(1, Buffer.from('iran_traffic', 'utf8')),
    ...features.map((f) => fieldBytes(2, f)),
    ...keys.map((k) => fieldBytes(3, Buffer.from(k, 'utf8'))),
    ...values.map((v) => fieldBytes(4, encodeValue(v))),
    fieldVarint(5, 4096), // extent = 4096
  ]);

  return fieldBytes(3, layer); // Tile.layers = field 3
}

function createStubTrafficServer() {
  return http.createServer((req, res) => {
    const parsed = new URL(req.url || '/', 'http://127.0.0.1');
    // Never log the raw query string / key.
    const safePath = parsed.pathname;
    if (req.method === 'GET' && safePath === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: true }));
    }

    const m = /^\/traffic\/(\d+)\/(\d+)\/(\d+)\/sdk$/.exec(safePath);
    if (req.method !== 'GET' || !m) {
      res.writeHead(404);
      return res.end();
    }

    const key = parsed.searchParams.get('key') || '';
    if (key === 'quota') {
      res.writeHead(481, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ status: 'ERROR', code: 481, message: 'quota exhausted' }));
    }
    if (key === 'invalid') {
      res.writeHead(480, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ status: 'ERROR', code: 480, message: 'invalid api key' }));
    }
    if (key === 'empty') {
      res.writeHead(204);
      return res.end();
    }
    if (key === 'fail') {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      return res.end('upstream error');
    }

    const tile = encodeTrafficTile(Number(m[1]), Number(m[2]), Number(m[3]));
    res.writeHead(200, {
      'Content-Type': 'application/x-protobuf',
      'Cache-Control': 'public, max-age=120',
    });
    return res.end(tile);
  });
}

if (require.main === module) {
  const port = Number(process.argv[2] || 18082);
  const server = createStubTrafficServer();
  server.listen(port, '127.0.0.1', () => {
    console.log(new Date().toISOString(), `stub-traffic listening on 127.0.0.1:${port}`);
  });
}

module.exports = { encodeTrafficTile, createStubTrafficServer };
