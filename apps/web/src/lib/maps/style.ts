import type { LayerSpecification, StyleSpecification } from 'maplibre-gl';
import { MAP_COLORS as C } from './theme';

/**
 * Our own light style over OpenMapTiles-schema vector tiles, plus the OSM
 * raster fallback and optional live traffic layers. Everything is fetched from
 * our own origin (see /api/maps/*), so no foreign host has to be reachable.
 */

export const ROUTE_SOURCE = 'bx-route';
export const CIRCLE_SOURCE = 'bx-radius';
export const VECTOR_SOURCE = 'omt';
export const RASTER_SOURCE = 'osm';
export const TRAFFIC_SOURCE = 'bx-traffic';
export const TRAFFIC_BEFORE_LAYER = 'water-name';

const FONT_MEDIUM = ['Estedad Medium'];
const FONT_BOLD = ['Estedad Bold'];
const NAME: ['coalesce', ...unknown[]] = ['coalesce', ['get', 'name:fa'], ['get', 'name']];

type Layer = Record<string, unknown> & { id: string };

const empty = () => ({ type: 'geojson' as const, data: { type: 'FeatureCollection' as const, features: [] } });

/** Zoom-interpolated line width. */
const width = (...stops: number[]) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops];
const classIn = (...classes: string[]) => ['match', ['get', 'class'], classes, true, false];
const subclassIn = (...subclasses: string[]) => ['match', ['get', 'subclass'], subclasses, true, false];

function fill(id: string, sourceLayer: string, color: string, extra: Record<string, unknown> = {}): Layer {
  return { id, type: 'fill', source: VECTOR_SOURCE, 'source-layer': sourceLayer, paint: { 'fill-color': color }, ...extra };
}

function road(id: string, classes: string[], color: string, stops: number[], extra: Record<string, unknown> = {}): Layer {
  return {
    id,
    type: 'line',
    source: VECTOR_SOURCE,
    'source-layer': 'transportation',
    filter: classIn(...classes),
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': width(...stops) },
    ...extra,
  };
}

function label(
  id: string,
  sourceLayer: string,
  color: string,
  font: string[],
  layout: Record<string, unknown>,
  extra: Record<string, unknown> = {},
): Layer {
  return {
    id,
    type: 'symbol',
    source: VECTOR_SOURCE,
    'source-layer': sourceLayer,
    layout: { 'text-field': NAME, 'text-font': font, 'text-max-width': 8, ...layout },
    paint: {
      'text-color': color,
      'text-halo-color': C.labelHalo,
      'text-halo-width': 2,
      'text-halo-blur': 0.5,
    },
    ...extra,
  };
}

const MOTORWAY = ['motorway', 'trunk'];
const MAIN = ['primary', 'secondary', 'tertiary'];
const MINOR = ['minor', 'service'];

/** Landmarks and everyday places; lower-ranked ones join as the user zooms in. */
const POI_FILTER = [
  'all',
  ['any', ['>=', ['zoom'], 18], ['<=', ['get', 'rank'], ['step', ['zoom'], 8, 17, 20]]],
  [
    'any',
    // Railway and metro stations share this OpenMapTiles class.
    classIn('railway', 'place_of_worship'),
    subclassIn(
      'hospital', 'clinic', 'pharmacy', 'school', 'university', 'college', 'bank',
      'bus_station', 'park', 'supermarket', 'grocery', 'bakery', 'restaurant', 'cafe', 'hotel', 'fuel',
      'police', 'post_office', 'mall',
    ),
  ],
];

/** Each digit in Latin, Arabic-Indic and Persian form, indexed by its value. */
const DIGIT_FORMS = Array.from({ length: 10 }, (_, d) => [
  String(d),
  String.fromCharCode(0x0660 + d),
  String.fromCharCode(0x06f0 + d),
]);
const ANY_DIGIT = DIGIT_FORMS.flat();
const TO_PERSIAN = DIGIT_FORMS.flatMap((forms) => [forms, forms[2]]);
/** One 'd' per digit: up to four digits, optionally '-' and up to three more. */
const HOUSE_NUMBER_SHAPES = [1, 2, 3, 4].flatMap((a) => {
  const head = 'd'.repeat(a);
  return [head, ...[1, 2, 3].map((b) => `${head}-${'d'.repeat(b)}`)];
});

/**
 * Filter and Persian-digit text for real house numbers (30, ۴۰۰, 61-13). Expressions have
 * no regex, so each character is classified with slice + match and the shape is checked.
 */
export function houseNumberExpressions() {
  const value = ['to-string', ['get', 'housenumber']];
  const maxLength = Math.max(...HOUSE_NUMBER_SHAPES.map((s) => s.length));
  const chars = Array.from({ length: maxLength }, (_, i) => ['slice', value, i, i + 1]);
  const shape = ['concat', ...chars.map((c) => ['match', c, ANY_DIGIT, 'd', '-', '-', '', '', 'x'])];
  return {
    // The slices cover only maxLength characters, so longer values must fail first.
    filter: ['all', ['<=', ['length', value], maxLength], ['match', shape, HOUSE_NUMBER_SHAPES, true, false]],
    text: ['concat', ...chars.map((c) => ['match', c, ...TO_PERSIAN, '-', '-', ''])],
  };
}

const HOUSE_NUMBER = houseNumberExpressions();

const baseLayers: Layer[] = [
  { id: 'background', type: 'background', paint: { 'background-color': C.land } },
  fill('residential', 'landuse', C.residential, { filter: classIn('residential', 'suburb', 'neighbourhood') }),
  fill('institution', 'landuse', C.institution, { filter: classIn('hospital', 'university', 'college') }),
  fill('green', 'landcover', C.park, { filter: classIn('grass', 'wood') }),
  fill('park', 'park', C.park),
  fill('cemetery', 'landuse', C.park, { filter: classIn('cemetery', 'pitch', 'stadium') }),
  fill('water', 'water', C.water),
  {
    id: 'waterway',
    type: 'line',
    source: VECTOR_SOURCE,
    'source-layer': 'waterway',
    paint: { 'line-color': C.water, 'line-width': width(10, 1.5, 18, 9) },
  },
  // Calm footprints from z15 so house numbers sit on visible blocks.
  fill('building', 'building', C.building, {
    minzoom: 15,
    paint: {
      'fill-color': C.building,
      'fill-outline-color': C.buildingLine,
      'fill-opacity': ['interpolate', ['linear'], ['zoom'], 15, 0, 16, 1],
    },
  }),
  road('path', ['path', 'track'], C.path, [15, 0.8, 19, 3], {
    minzoom: 15,
    paint: { 'line-color': C.path, 'line-width': width(15, 0.8, 19, 3), 'line-dasharray': [1.5, 1.5] },
    layout: { 'line-join': 'round' },
  }),

  // Road casings first so junctions merge cleanly.
  road('minor-casing', MINOR, C.roadMinorCasing, [13, 1.6, 15, 6.2, 18, 18, 19, 24], { minzoom: 13 }),
  road('main-casing', MAIN, C.roadMainCasing, [9, 1.8, 12, 3.8, 15, 13.5, 18, 30, 19, 38], { minzoom: 9 }),
  road('motorway-casing', MOTORWAY, C.roadMotorwayCasing, [6, 1.6, 10, 4.2, 15, 17.5, 18, 36, 19, 46]),

  // Road fills in clear 3-tier visual hierarchy.
  road('minor', MINOR, C.roadMinor, [13, 0.8, 15, 4.6, 18, 15.5, 19, 21], { minzoom: 13 }),
  road('main', MAIN, C.roadMain, [9, 1.0, 12, 2.4, 15, 10.5, 18, 26, 19, 34], { minzoom: 9 }),
  road('motorway', MOTORWAY, C.roadMotorway, [6, 0.9, 10, 2.8, 15, 14, 18, 31, 19, 41]),

  road('rail', ['rail', 'transit'], C.rail, [12, 0.8, 18, 2.5], { minzoom: 12 }),
  {
    id: 'boundary',
    type: 'line',
    source: VECTOR_SOURCE,
    'source-layer': 'boundary',
    filter: ['all', ['<=', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]],
    paint: { 'line-color': C.boundary, 'line-width': 1, 'line-dasharray': [3, 2] },
  },

  // Traffic layers are dynamically inserted right before `water-name` (between roads and labels).
  label('water-name', 'water_name', C.labelWater, FONT_MEDIUM, { 'text-size': 13 }),
  // Symbol layers further down win label collisions: house numbers, POIs, streets, districts, main roads.
  {
    id: 'house-number',
    type: 'symbol',
    source: VECTOR_SOURCE,
    'source-layer': 'housenumber',
    minzoom: 16,
    filter: HOUSE_NUMBER.filter,
    layout: {
      'text-field': HOUSE_NUMBER.text,
      'text-font': FONT_MEDIUM,
      'text-size': ['interpolate', ['linear'], ['zoom'], 16, 11, 18, 12.5, 20, 14],
      'text-padding': 3,
    },
    paint: { 'text-color': C.houseNumber, 'text-halo-color': C.labelHalo, 'text-halo-width': 1.5 },
  },
  {
    id: 'poi-badge-halo',
    type: 'circle',
    source: VECTOR_SOURCE,
    'source-layer': 'poi',
    minzoom: 16,
    filter: POI_FILTER,
    paint: {
      'circle-radius': 7,
      'circle-color': C.labelHalo,
      'circle-opacity': 0.92,
    },
  },
  {
    id: 'poi-badge',
    type: 'circle',
    source: VECTOR_SOURCE,
    'source-layer': 'poi',
    minzoom: 16,
    filter: POI_FILTER,
    paint: {
      'circle-radius': 4.5,
      'circle-color': C.poiBadge,
      'circle-stroke-color': C.ink,
      'circle-stroke-width': 2,
    },
  },
  label(
    'poi-name',
    'poi',
    C.poi,
    FONT_MEDIUM,
    { 'text-size': 12, 'text-anchor': 'top', 'text-offset': [0, 0.85] },
    { minzoom: 16, filter: POI_FILTER },
  ),
  label(
    'alley-name',
    'transportation_name',
    C.label,
    FONT_MEDIUM,
    { 'symbol-placement': 'line', 'symbol-spacing': 320, 'text-size': 12 },
    { minzoom: 15, filter: classIn(...MINOR) },
  ),
  label(
    'street-name',
    'transportation_name',
    C.label,
    FONT_MEDIUM,
    {
      'symbol-placement': 'line',
      'symbol-spacing': 320,
      'text-size': ['interpolate', ['linear'], ['zoom'], 14.5, 13, 17, 15],
    },
    { minzoom: 14.5, filter: ['!', classIn(...MOTORWAY, ...MAIN, ...MINOR)] },
  ),
  label(
    'district-name',
    'place',
    C.labelStrong,
    FONT_BOLD,
    { 'text-size': ['interpolate', ['linear'], ['zoom'], 11.5, 15, 15.5, 17] },
    { minzoom: 11.5, filter: classIn('suburb', 'quarter', 'neighbourhood') },
  ),
  label(
    'road-name',
    'transportation_name',
    C.labelStrong,
    FONT_BOLD,
    {
      'symbol-placement': 'line',
      'symbol-spacing': 300,
      'text-size': ['interpolate', ['linear'], ['zoom'], 12, 13, 16, 15],
    },
    { minzoom: 12, filter: classIn(...MOTORWAY, ...MAIN) },
  ),
  label(
    'town-name',
    'place',
    C.labelStrong,
    FONT_BOLD,
    { 'text-size': ['interpolate', ['linear'], ['zoom'], 6, 13, 13, 18] },
    { maxzoom: 14.5, filter: classIn('city', 'town', 'village') },
  ),
];

const TRAFFIC_COLOR = [
  'match',
  ['get', 'traffic'],
  [1],
  C.trafficFree,
  [2, 5],
  C.trafficSlow,
  [3],
  C.trafficHeavy,
  [4],
  C.trafficJam,
  'rgba(0,0,0,0)',
];

/** Vector traffic overlay layers; widths sit inside the road fills below labels. */
export function trafficLayers(visible: boolean): LayerSpecification[] {
  const vis = visible ? 'visible' : 'none';
  const layers: Layer[] = [
    {
      id: 'traffic-minor',
      type: 'line',
      source: TRAFFIC_SOURCE,
      'source-layer': 'iran_traffic',
      minzoom: 14,
      filter: [
        'match',
        ['get', 'highway'],
        ['tertiary', 'tertiary_link', 'secondary_link', 'residential', 'primary_link', 'secondary'],
        true,
        false,
      ],
      layout: { visibility: vis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': TRAFFIC_COLOR,
        'line-opacity': 0.9,
        'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 14, 2.2, 16, 3.8, 19, 7],
        'line-offset': ['interpolate', ['exponential', 1.11], ['zoom'], 14, 0.4, 22, 0],
      },
    },
    {
      id: 'traffic-primary',
      type: 'line',
      source: TRAFFIC_SOURCE,
      'source-layer': 'iran_traffic',
      minzoom: 7,
      filter: ['match', ['get', 'highway'], ['primary', 'trunk_link', 'motorway_link'], true, false],
      layout: { visibility: vis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': TRAFFIC_COLOR,
        'line-opacity': 0.9,
        'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 7, 1, 12, 2, 15, 5, 19, 10],
        'line-offset': ['interpolate', ['exponential', 1.11], ['zoom'], 12, 0.6, 22, 0],
      },
    },
    {
      id: 'traffic-highway',
      type: 'line',
      source: TRAFFIC_SOURCE,
      'source-layer': 'iran_traffic',
      minzoom: 7,
      filter: ['match', ['get', 'highway'], ['trunk', 'motorway'], true, false],
      layout: { visibility: vis, 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': TRAFFIC_COLOR,
        'line-opacity': 0.9,
        'line-width': ['interpolate', ['exponential', 1.35], ['zoom'], 7, 1.2, 12, 2.6, 15, 6.5, 19, 12],
        'line-offset': ['interpolate', ['exponential', 1.11], ['zoom'], 10, 1, 22, 0],
      },
    },
  ];
  return layers as unknown as LayerSpecification[];
}

export const TRAFFIC_LAYER_IDS = ['traffic-minor', 'traffic-primary', 'traffic-highway'] as const;

const overlayLayers: Layer[] = [
  { id: 'bx-radius-fill', type: 'fill', source: CIRCLE_SOURCE, paint: { 'fill-color': C.sky, 'fill-opacity': 0.14 } },
  {
    id: 'bx-radius-line',
    type: 'line',
    source: CIRCLE_SOURCE,
    paint: { 'line-color': C.accentDeep, 'line-width': 1.5, 'line-opacity': 0.55, 'line-dasharray': [2, 2] },
  },
  // Ink line, 7px on a white 13px casing.
  ...(
    [
      ['bx-route-casing', C.routeCasing, 13],
      ['bx-route-line', C.route, 7],
    ] as const
  ).map(([id, color, lineWidth]) => ({
    id,
    type: 'line',
    source: ROUTE_SOURCE,
    layout: { 'line-cap': 'butt', 'line-join': 'miter' },
    paint: { 'line-color': color, 'line-width': lineWidth },
  })),
];

const overlaySources = () => ({ [ROUTE_SOURCE]: empty(), [CIRCLE_SOURCE]: empty() });

export function vectorStyle(origin: string): StyleSpecification {
  return {
    version: 8,
    glyphs: `${origin}/api/maps/glyphs/{fontstack}/{range}.pbf`,
    sources: {
      [VECTOR_SOURCE]: { type: 'vector', tiles: [`${origin}/api/maps/vector/{z}/{x}/{y}`], minzoom: 0, maxzoom: 14 },
      ...overlaySources(),
    },
    layers: [...baseLayers, ...overlayLayers] as unknown as LayerSpecification[],
  };
}

export function rasterStyle(origin: string): StyleSpecification {
  return {
    version: 8,
    sources: {
      [RASTER_SOURCE]: { type: 'raster', tiles: [`${origin}${RASTER_TILES}`], tileSize: 256, maxzoom: 19 },
      ...overlaySources(),
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': C.land } },
      // Cool sky tint so the OSM raster fallback harmonises with the flat v2 palette.
      {
        id: 'osm',
        type: 'raster',
        source: RASTER_SOURCE,
        paint: {
          'raster-hue-rotate': 185,
          'raster-saturation': -0.55,
          'raster-contrast': -0.1,
          'raster-brightness-min': 0.16,
          'raster-brightness-max': 0.98,
        },
      },
      { id: 'osm-tint', type: 'background', paint: { 'background-color': C.land, 'background-opacity': 0.22 } },
      ...overlayLayers,
    ] as unknown as LayerSpecification[],
  };
}

export const RASTER_TILES = '/api/maps/tiles/{z}/{x}/{y}.png';
