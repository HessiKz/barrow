/** What the Map component needs from a renderer. Points are [lat, lng]. */
export type LatLng = [number, number];

export type Circle = { lat: number; lng: number; radiusM: number };

export type Padding = { top: number; bottom: number; left: number; right: number };

export type MarkerHandle = { move: (at: LatLng) => void; remove: () => void };

export type Camera = {
  center?: LatLng;
  zoom?: number;
  duration: number;
  /** Where `center` should land, in pixels from the middle of the map. */
  offset?: [number, number];
};

export type EngineEvents = {
  /** The camera is usable; fired once. */
  ready: () => void;
  /** Something is on screen (or the engine gave up waiting). */
  painted: () => void;
  /** Which tiles are being drawn. */
  basemap: (kind: 'vector' | 'raster') => void;
  /** True while even the fallback tiles cannot be loaded. */
  offline: (offline: boolean) => void;
  /** The renderer itself stopped working (lost WebGL context). */
  dead: () => void;
  click: (lat: number, lng: number) => void;
  moveStart: () => void;
  moveEnd: (lat: number, lng: number) => void;
  zoomEnd: (zoom: number) => void;
  trafficError?: () => void;
};

export type EngineOptions = {
  container: HTMLElement;
  center: LatLng;
  zoom: number;
  interactive: boolean;
  events: EngineEvents;
};

export interface MapEngine {
  resize: () => void;
  stop: () => void;
  destroy: () => void;
  center: () => { lat: number; lng: number };
  zoom: () => number;
  contains: (at: LatLng) => boolean;
  easeTo: (camera: Camera) => void;
  fit: (points: LatLng[], options: { padding: Padding; maxZoom: number; bearing?: number; duration: number }) => void;
  setInteractive: (interactive: boolean, picking: boolean) => void;
  setRoute: (line: LatLng[] | null) => void;
  setCircle: (circle: Circle | null) => void;
  setTraffic?: (visible: boolean, version?: number) => void;
  addMarker: (element: HTMLElement, at: LatLng, anchor: 'center' | 'bottom') => MarkerHandle;
}

export function circleRing({ lat, lng, radiusM }: Circle, steps = 72): [number, number][] {
  const latR = radiusM / 111_320;
  const lngR = radiusM / (111_320 * Math.cos((lat * Math.PI) / 180));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = (i / steps) * Math.PI * 2;
    return [lng + lngR * Math.cos(a), lat + latR * Math.sin(a)];
  });
}
