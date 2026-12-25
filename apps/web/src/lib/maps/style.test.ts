// Run: node --experimental-strip-types --test src/lib/maps/style.test.ts
import assert from 'node:assert/strict';
import { createRequire, registerHooks } from 'node:module';
import { test } from 'node:test';

registerHooks({
  resolve(specifier, context, next) {
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && !/\.[a-z]+$/i.test(specifier)) {
      return next(`${specifier}.ts`, context);
    }
    return next(specifier, context);
  },
});

// pnpm nests the style spec inside maplibre-gl's own node_modules, so resolve it from there.
const spec = createRequire(import.meta.resolve('maplibre-gl'))('@maplibre/maplibre-gl-style-spec');
const { houseNumberExpressions, rasterStyle, TRAFFIC_SOURCE, trafficLayers, vectorStyle } = await import('./style.ts');

const ORIGIN = 'https://example.test';
const point = (properties: Record<string, unknown>) => ({ type: 1, properties });
const errors = (style: unknown) => spec.validateStyleMin(style).map((error: { message: string }) => error.message);

const house = houseNumberExpressions();
const passes = spec.featureFilter(house.filter).filter;
const label = spec.createExpression(house.text, spec.latest.layout_symbol['text-field']);

/** What the map prints for a housenumber value, or null when the filter drops it. */
function shown(housenumber?: unknown): string | null {
  const feature = point(housenumber === undefined ? {} : { housenumber });
  if (!passes({ zoom: 17 }, feature)) return null;
  return String(label.value.evaluate({ zoom: 17 }, feature));
}

test('house number text compiles as a text-field expression', () => {
  assert.equal(label.result, 'success', JSON.stringify(label.value));
});

test('real house numbers are shown, always with Persian digits', () => {
  assert.equal(shown('30'), '۳۰');
  assert.equal(shown('65'), '۶۵');
  assert.equal(shown('61-13'), '۶۱-۱۳');
  assert.equal(shown('۴۰۰'), '۴۰۰');
  assert.equal(shown('۱۳۱'), '۱۳۱');
  assert.equal(shown('٤٥'), '۴۵');
  assert.equal(shown('7'), '۷');
  assert.equal(shown('1234-567'), '۱۲۳۴-۵۶۷');
});

test('units, building names, addresses and phone numbers are hidden', () => {
  const junk = [
    'واحد ۷۱۷',
    'ساختمان عالم آرا',
    'تهران، خیابان آزادی، پلاک ۱۲',
    '09121234567',
    '۰۹۱۲۱۲۳۴۵۶۷',
    '+989121234567',
    '12345',
    '1234-5678',
    '12-',
    '-12',
    '1--2',
    '1-2-3',
    '12a',
    ' 12',
    '',
  ];
  for (const value of junk) assert.equal(shown(value), null, value);
  assert.equal(shown(), null);
});

test('POIs join by rank: up to 8 at z16, 20 at z17, every listed kind at z18', () => {
  const poi = vectorStyle(ORIGIN).layers.find((layer) => layer.id === 'poi-name');
  const shows = spec.featureFilter(poi?.filter).filter;
  const at = (zoom: number, properties: Record<string, unknown>) => shows({ zoom }, point(properties));
  const metro = { class: 'railway', subclass: 'subway', rank: 8 };
  const pharmacy = { subclass: 'pharmacy', rank: 20 };
  const bakery = { subclass: 'bakery', rank: 45 };
  assert.deepEqual(
    [at(16, metro), at(16, pharmacy), at(17, pharmacy), at(17, bakery), at(18, bakery)],
    [true, false, true, false, true],
  );
  assert.equal(at(18, { class: 'post', subclass: 'post_box', rank: 1 }), false);
  assert.equal(at(18, { class: 'shop', subclass: 'clothes', rank: 1 }), false);
});

test('vector style (with traffic layers) and raster style pass the style spec validator', () => {
  const style = vectorStyle(ORIGIN);
  assert.deepEqual(errors(style), []);
  const traffic = { type: 'vector', tiles: [`${ORIGIN}/api/maps/traffic/{z}/{x}/{y}`], minzoom: 1, maxzoom: 14 };
  const withTraffic = {
    ...style,
    sources: { ...style.sources, [TRAFFIC_SOURCE]: traffic },
    layers: [...style.layers, ...trafficLayers(true)],
  };
  assert.deepEqual(errors(withTraffic), []);
  assert.deepEqual(errors(rasterStyle(ORIGIN)), []);
});

test('label order: main roads over districts, streets, POIs, then house numbers', () => {
  const ids = vectorStyle(ORIGIN).layers.map((layer) => layer.id);
  const order = ['building', 'motorway', 'house-number', 'poi-name', 'alley-name', 'street-name', 'district-name', 'road-name'];
  const positions = order.map((id) => ids.indexOf(id));
  assert.ok(!positions.includes(-1), positions.join());
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
});
