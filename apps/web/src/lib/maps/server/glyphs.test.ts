// Run: node --experimental-strip-types --test src/lib/maps/server/glyphs.test.ts
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';

// Node strip-types needs explicit .ts extensions on extensionless bundler imports.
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

const { createLocalGlyphLoader, resolveLocalGlyphRoot } = await import('./glyphs.ts');
const { parseGlyphs } = await import('./proxy-core.ts');
const { GET: getGlyphRoute } = await import('../../../app/api/maps/glyphs/[fontstack]/[range]/route.ts');
import type { Body } from './proxy-core.ts';

type ParsedGlyph = {
  id: number;
  bitmap: Uint8Array;
  width: number;
  height: number;
  left: number;
  top: number;
  advance: number;
};

function readVarint(buf: Uint8Array, pos: number): [number, number] {
  let val = 0;
  let shift = 0;
  for (;;) {
    const b = buf[pos++];
    val |= (b & 0x7f) << shift;
    if ((b & 0x80) === 0) return [val >>> 0, pos];
    shift += 7;
  }
}

function unzigzag(n: number): number {
  return (n >>> 1) ^ -(n & 1);
}

function parseGlyphPbf(buf: Uint8Array): { name: string; range: string; glyphs: Map<number, ParsedGlyph> } {
  let pos = 0;
  let name = '';
  let range = '';
  const glyphs = new Map<number, ParsedGlyph>();
  const dec = new TextDecoder();

  while (pos < buf.length) {
    const [tag, p1] = readVarint(buf, pos);
    pos = p1;
    if ((tag >>> 3) !== 1 || (tag & 7) !== 2) break;
    const [len, p2] = readVarint(buf, pos);
    const end = p2 + len;
    pos = p2;
    while (pos < end) {
      const [t2, q1] = readVarint(buf, pos);
      pos = q1;
      const f2 = t2 >>> 3;
      const [l2, q2] = readVarint(buf, pos);
      pos = q2;
      if (f2 === 1) {
        name = dec.decode(buf.subarray(pos, pos + l2));
        pos += l2;
      } else if (f2 === 2) {
        range = dec.decode(buf.subarray(pos, pos + l2));
        pos += l2;
      } else if (f2 === 3) {
        const gend = pos + l2;
        const g: ParsedGlyph = { id: 0, bitmap: new Uint8Array(0), width: 0, height: 0, left: 0, top: 0, advance: 0 };
        while (pos < gend) {
          const [t3, r1] = readVarint(buf, pos);
          pos = r1;
          const f3 = t3 >>> 3;
          if (f3 === 1) [g.id, pos] = readVarint(buf, pos);
          else if (f3 === 2) {
            const [blen, r2] = readVarint(buf, pos);
            g.bitmap = buf.subarray(r2, r2 + blen);
            pos = r2 + blen;
          } else if (f3 === 3) [g.width, pos] = readVarint(buf, pos);
          else if (f3 === 4) [g.height, pos] = readVarint(buf, pos);
          else if (f3 === 5) {
            const [v, r2] = readVarint(buf, pos);
            g.left = unzigzag(v);
            pos = r2;
          } else if (f3 === 6) {
            const [v, r2] = readVarint(buf, pos);
            g.top = unzigzag(v);
            pos = r2;
          } else if (f3 === 7) [g.advance, pos] = readVarint(buf, pos);
        }
        glyphs.set(g.id, g);
      } else {
        pos += l2;
      }
    }
  }
  return { name, range, glyphs };
}

test('local glyph loader serves local files and falls back to Noto per missing range', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'barrow-glyphs-'));
  try {
    mkdirSync(path.join(dir, 'Estedad Medium'), { recursive: true });
    writeFileSync(path.join(dir, 'Estedad Medium', '0-255.pbf'), Buffer.from('local-pbf'));

    const calls: string[] = [];
    const fallback = async (font: string, range: string): Promise<Body> => {
      calls.push(`${font}/${range}`);
      return { bytes: new Uint8Array(Buffer.from(`fallback:${font}:${range}`)), type: 'application/x-protobuf' };
    };
    const load = createLocalGlyphLoader({ rootDir: () => dir, fallback });

    const local = await load('Estedad Medium', '0-255');
    assert.equal(gunzipSync(local.bytes).toString('utf8'), 'local-pbf');
    assert.equal(calls.length, 0);

    // Missing Estedad Medium range falls back to Noto Sans Regular.
    const fbMed = await load('Estedad Medium', '1024-1279');
    assert.equal(new TextDecoder().decode(fbMed.bytes), 'fallback:Noto Sans Regular:1024-1279');

    // Missing Estedad Bold range falls back to Noto Sans Bold.
    const fbBold = await load('Estedad Bold', '1024-1279');
    assert.equal(new TextDecoder().decode(fbBold.bytes), 'fallback:Noto Sans Bold:1024-1279');

    // Old fontstack still goes straight to upstream.
    const old = await load('Noto Sans Regular', '0-255');
    assert.equal(new TextDecoder().decode(old.bytes), 'fallback:Noto Sans Regular:0-255');
    assert.deepEqual(calls, [
      'Noto Sans Regular/1024-1279',
      'Noto Sans Bold/1024-1279',
      'Noto Sans Regular/0-255',
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('generated Estedad Medium and Bold PBFs cover Persian presentation forms, digits, Latin, and ZWNJ', async () => {
  const root = resolveLocalGlyphRoot();
  const load = createLocalGlyphLoader({
    rootDir: () => root,
    fallback: async () => {
      throw new Error('unexpected fallback for covered Estedad range');
    },
  });

  for (const font of ['Estedad Medium', 'Estedad Bold']) {
    // Basic Latin + punctuation + space
    assert.equal(parseGlyphs(font, '0-255.pbf'), '0-255');
    const latin = parseGlyphPbf(gunzipSync((await load(font, '0-255')).bytes));
    assert.equal(latin.name, font);
    assert.equal(latin.range, '0-255');
    for (const cp of [0x20, 0x30, 0x39, 0x41, 0x7a, 0xab, 0xbb]) {
      assert.ok(latin.glyphs.has(cp), `${font} missing U+${cp.toString(16)}`);
    }
    const space = latin.glyphs.get(0x20)!;
    assert.equal(space.bitmap.length, 0);
    assert.ok(space.advance > 0);
    const capA = latin.glyphs.get(0x41)!;
    assert.equal(capA.bitmap.length, (capA.width + 6) * (capA.height + 6));

    // Persian & Arabic digits + punctuation
    const arabic = parseGlyphPbf(gunzipSync((await load(font, '1536-1791')).bytes));
    for (const cp of [0x06f0, 0x06f3, 0x06f9, 0x0660, 0x0669, 0x060c, 0x061b, 0x061f]) {
      const g = arabic.glyphs.get(cp);
      assert.ok(g && g.bitmap.length === (g.width + 6) * (g.height + 6) && g.width > 0, `${font} U+${cp.toString(16)}`);
    }

    // ZWNJ must be zero-width and have no visible outline
    const punct = parseGlyphPbf(gunzipSync((await load(font, '8192-8447')).bytes));
    const zwnj = punct.glyphs.get(0x200c);
    assert.ok(zwnj, `${font} missing ZWNJ`);
    assert.equal(zwnj.advance, 0);
    assert.equal(zwnj.width, 0);
    assert.equal(zwnj.bitmap.length, 0);

    // Persian presentation forms A: پ چ ژ گ ک ی
    const pfa = parseGlyphPbf(gunzipSync((await load(font, '64256-64511')).bytes));
    for (const cp of [
      0xfb56, 0xfb57, 0xfb58, 0xfb59, // پ
      0xfb7a, 0xfb7b, 0xfb7c, 0xfb7d, // چ
      0xfb8a, 0xfb8b, // ژ
      0xfb8e, 0xfb8f, 0xfb90, 0xfb91, // ک
      0xfb92, 0xfb93, 0xfb94, 0xfb95, // گ
      0xfbfc, 0xfbfd, 0xfbfe, 0xfbff, // ی
    ]) {
      const g = pfa.glyphs.get(cp);
      assert.ok(g && g.width > 0 && g.bitmap.length === (g.width + 6) * (g.height + 6), `${font} PF-A U+${cp.toString(16)}`);
    }

    // Presentation forms B: Persian/Arabic joining forms + lam-alef + synthesized alef maksura
    const pfb = parseGlyphPbf(gunzipSync((await load(font, '65024-65279')).bytes));
    for (const cp of [0xfe8e, 0xfe91, 0xfea7, 0xfeae, 0xfebc, 0xfecc, 0xfedf, 0xfee0, 0xfee5, 0xfeea, 0xfeef, 0xfef0, 0xfef5, 0xfef6, 0xfef7, 0xfef8, 0xfef9, 0xfefa, 0xfefb, 0xfefc]) {
      const g = pfb.glyphs.get(cp);
      assert.ok(g && g.width > 0 && g.bitmap.length === (g.width + 6) * (g.height + 6), `${font} PF-B U+${cp.toString(16)}`);
    }
  }
});

test('glyph API route serves Estedad PBFs and rejects bad fontstacks/ranges', async () => {
  const ok = await getGlyphRoute(
    new Request('http://localhost/api/maps/glyphs/Estedad%20Medium/65024-65279.pbf', {
      headers: { 'accept-encoding': 'gzip' },
    }),
    { params: Promise.resolve({ fontstack: 'Estedad%20Medium', range: '65024-65279.pbf' }) },
  );
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('content-type'), 'application/x-protobuf');
  assert.equal(ok.headers.get('content-encoding'), 'gzip');
  const parsed = parseGlyphPbf(gunzipSync(new Uint8Array(await ok.arrayBuffer())));
  assert.equal(parsed.name, 'Estedad Medium');
  assert.ok(parsed.glyphs.has(0xfefb), 'lam-alef isolated present');

  const badFont = await getGlyphRoute(new Request('http://localhost/'), {
    params: Promise.resolve({ fontstack: 'Unknown%20Font', range: '0-255.pbf' }),
  });
  assert.equal(badFont.status, 400);

  const badEncoding = await getGlyphRoute(new Request('http://localhost/'), {
    params: Promise.resolve({ fontstack: '%ZZ', range: '0-255.pbf' }),
  });
  assert.equal(badEncoding.status, 400);

  const badRange = await getGlyphRoute(new Request('http://localhost/'), {
    params: Promise.resolve({ fontstack: 'Estedad%20Bold', range: '1-256.pbf' }),
  });
  assert.equal(badRange.status, 400);
});
