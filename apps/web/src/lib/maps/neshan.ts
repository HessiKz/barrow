export const NESHAN_STYLE = 'https://static.neshan.org/sdk/maplibre/styles/light.json';

type PaintableMap = {
  getLayer: (id: string) => unknown;
  setPaintProperty: (id: string, name: string, value: unknown) => void;
};

function paint(map: PaintableMap, id: string, name: string, value: unknown) {
  if (!map.getLayer(id)) return;
  try {
    map.setPaintProperty(id, name, value);
  } catch {
    /* layer schema can differ across SDK builds */
  }
}

/** Cool the Neshan light style so highways/background match Barrow, not ochre. */
export function applyBarrowMapPaint(map: PaintableMap) {
  paint(map, 'background', 'background-color', '#f8fcff');
  paint(map, 'water', 'fill-color', '#c5e4fa');
  paint(map, '3D', 'fill-extrusion-color', '#e7f2f8');
  paint(map, 'residential', 'fill-color', 'hsla(204, 40%, 90%, 0.45)');

  const highwayFill = '#d4eaf8';
  const highwayEdge = '#8fc5ed';
  for (const id of [
    'highways',
    'highways tunnel',
    'highway bridge',
    'highways bridge',
  ]) {
    paint(map, id, 'line-color', highwayFill);
  }
  for (const id of [
    'motorway border',
    'trunk border',
    'highways tunnel border',
    'highways bridge border',
  ]) {
    paint(map, id, 'line-color', highwayEdge);
  }
}

let preloadPromise: Promise<unknown> | null = null;

export function preloadMapAssets() {
  if (preloadPromise) return preloadPromise;
  preloadPromise = Promise.all([
    import('@/components/shared/Map'),
    fetch(NESHAN_STYLE, { mode: 'cors', credentials: 'omit' }).catch(() => null),
  ]);
  return preloadPromise;
}
