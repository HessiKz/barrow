/** MapLibre renderer: vector tiles, falling back to raster in place. */
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { circleRing, type Circle, type EngineOptions, type LatLng, type MapEngine } from './engine';
import { monitorTiles, type TileMonitor } from './monitor';
import { createMoveTracker } from './move-tracker';
import {
  CIRCLE_SOURCE,
  rasterStyle,
  ROUTE_SOURCE,
  TRAFFIC_BEFORE_LAYER,
  TRAFFIC_LAYER_IDS,
  TRAFFIC_SOURCE,
  trafficLayers,
  vectorStyle,
} from './style';

const VECTOR_RETRY_MS = 2 * 60_000;
/** While on raster tiles, how often to ask whether the vector map is back. */
const VECTOR_RECOVERY_MS = 20_000;
/** Shared by all maps so one failure does not cost every screen a timeout. */
let vectorFailedAt = 0;

const toLngLat = (p: LatLng): [number, number] => [p[1], p[0]];
const easing = (t: number) => 1 - Math.pow(1 - t, 3);
const collection = (geometry: GeoJSON.Geometry | null): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: geometry ? [{ type: 'Feature', properties: {}, geometry }] : [],
});

function loadRtlPlugin() {
  if (maplibregl.getRTLTextPluginStatus() !== 'unavailable') return;
  // Without it Persian labels render disconnected and reversed.
  maplibregl.setRTLTextPlugin('/vendor/mapbox-gl-rtl-text.js', false).catch((err) => {
    console.warn('map: RTL text plugin failed to load', err);
  });
}

/** Throws when WebGL is unavailable; the caller then uses the DOM renderer. */
export function createGlEngine({ container, center, zoom, interactive, events }: EngineOptions): MapEngine {
  loadRtlPlugin();
  const origin = window.location.origin;
  let raster = Date.now() - vectorFailedAt < VECTOR_RETRY_MS;

  const map = new maplibregl.Map({
    container,
    style: raster ? rasterStyle(origin) : vectorStyle(origin),
    center: toLngLat(center),
    zoom,
    interactive,
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    fadeDuration: 150,
  });

  let destroyed = false;
  let ready = false;
  let styleReady = false;
  let route: LatLng[] | null = null;
  let circle: Circle | null = null;
  let trafficVisible = false;
  let trafficVersion = 0;
  let appliedTrafficVersion = -1;
  let monitor: TileMonitor;
  let lost: ReturnType<typeof setTimeout> | undefined;

  const tracker = createMoveTracker({
    interactive,
    onStart: () => events.moveStart(),
    onEnd: (lat, lng) => events.moveEnd(lat, lng),
    getCenter: () => map.getCenter(),
    isMoving: () => map.isMoving(),
  });

  const push = (id: string, data: GeoJSON.FeatureCollection) =>
    (map.getSource(id) as maplibregl.GeoJSONSource | undefined)?.setData(data);
  const drawRoute = () =>
    push(ROUTE_SOURCE, collection(route ? { type: 'LineString', coordinates: route.map(toLngLat) } : null));
  const drawCircle = () =>
    push(CIRCLE_SOURCE, collection(circle ? { type: 'Polygon', coordinates: [circleRing(circle)] } : null));

  const syncTraffic = () => {
    if (!styleReady || destroyed) return;
    const existing = map.getSource(TRAFFIC_SOURCE) as maplibregl.VectorTileSource | undefined;
    if (!trafficVisible) {
      for (const id of TRAFFIC_LAYER_IDS) {
        if (map.getLayer(id)) map.removeLayer(id);
      }
      if (existing) map.removeSource(TRAFFIC_SOURCE);
      appliedTrafficVersion = -1;
      return;
    }
    const tileUrl = `${origin}/api/maps/traffic/{z}/{x}/{y}${trafficVersion ? `?v=${trafficVersion}` : ''}`;
    if (!existing) {
      map.addSource(TRAFFIC_SOURCE, { type: 'vector', tiles: [tileUrl], minzoom: 1, maxzoom: 14 });
      const beforeId = map.getLayer(TRAFFIC_BEFORE_LAYER)
        ? TRAFFIC_BEFORE_LAYER
        : map.getLayer('bx-radius-fill')
          ? 'bx-radius-fill'
          : undefined;
      for (const layer of trafficLayers(true)) {
        if (!map.getLayer(layer.id)) map.addLayer(layer, beforeId);
      }
      appliedTrafficVersion = trafficVersion;
    } else {
      if (appliedTrafficVersion !== trafficVersion && typeof existing.setTiles === 'function') {
        existing.setTiles([tileUrl]);
        appliedTrafficVersion = trafficVersion;
      }
      for (const id of TRAFFIC_LAYER_IDS) {
        if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'visible');
      }
    }
  };

  // One hiccup (a restart, a cold cache) must not cost the vector map, so a
  // failure is confirmed with a direct request before switching for good.
  let secondChance = true;
  const vectorAnswers = async () => {
    const c = map.getCenter();
    const z = Math.max(0, Math.min(14, Math.floor(map.getZoom())));
    const n = 2 ** z;
    const lat = (c.lat * Math.PI) / 180;
    const x = Math.floor(((c.lng + 180) / 360) * n);
    const y = Math.floor(((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * n);
    try {
      await new Promise((r) => setTimeout(r, 1500));
      const res = await fetch(`/api/maps/vector/${z}/${x}/${y}`, { cache: 'reload', signal: AbortSignal.timeout(8000) });
      return res.status === 200;
    } catch {
      return false;
    }
  };
  const toRaster = () => {
    raster = true;
    styleReady = false;
    vectorFailedAt = Date.now();
    console.warn('map: vector tiles unavailable, using raster tiles');
    map.setStyle(rasterStyle(origin), { diff: false });
    events.basemap('raster');
    watch();
    awaitVector();
  };
  // The raster map is a stopgap: one slow moment must not leave the screen on
  // it until a reload.
  let recovery: ReturnType<typeof setTimeout> | undefined;
  const awaitVector = () => {
    clearTimeout(recovery);
    recovery = setTimeout(async () => {
      const back = !document.hidden && (await vectorAnswers());
      if (destroyed || !raster) return;
      if (!back) {
        awaitVector();
        return;
      }
      raster = false;
      styleReady = false;
      vectorFailedAt = 0;
      secondChance = true;
      monitor.stop();
      map.setStyle(vectorStyle(origin), { diff: false });
      events.basemap('vector');
      events.offline(false);
      watch();
    }, VECTOR_RECOVERY_MS);
  };
  const failed = async () => {
    if (destroyed) return;
    if (raster) {
      events.painted();
      events.offline(true);
      return;
    }
    const retry = secondChance && (await vectorAnswers());
    secondChance = false;
    if (destroyed) return;
    if (!retry) {
      events.painted();
      toRaster();
      return;
    }
    styleReady = false;
    map.setStyle(vectorStyle(origin), { diff: false });
    watch();
  };
  const watch = () => {
    monitor = monitorTiles(
      () => void failed(),
      undefined,
      () => container.clientWidth === 0 || container.clientHeight === 0,
    );
  };
  events.basemap(raster ? 'raster' : 'vector');
  watch();
  if (raster) awaitVector();

  map.on('data', (e) => {
    const event = e as unknown as { dataType?: string; tile?: { state?: string }; sourceId?: string };
    if (event.dataType !== 'source' || event.tile?.state !== 'loaded') return;
    if (event.sourceId !== (raster ? 'osm' : 'omt')) return;
    monitor.ok();
    events.offline(false);
    events.painted();
  });
  map.on('error', (e) => {
    const event = e as unknown as { sourceId?: string; error?: { message?: string; url?: string } };
    const url = event.error?.url ?? event.error?.message ?? '';
    // A failing traffic tile must never trigger raster fallback or an offline banner.
    if (event.sourceId === TRAFFIC_SOURCE || url.includes('/api/maps/traffic/')) {
      events.trafficError?.();
      return;
    }
    // Tile and glyph failures; unrelated warnings must not drop the vector map.
    if (event.sourceId === 'omt' || event.sourceId === 'osm' || url.includes('/api/maps/')) monitor.error();
  });
  map.on('style.load', () => {
    styleReady = true;
    appliedTrafficVersion = -1;
    drawRoute();
    drawCircle();
    syncTraffic();
    if (ready) return;
    ready = true;
    events.ready();
  });
  map.on('zoomend', () => events.zoomEnd(map.getZoom()));
  map.on('webglcontextlost', () => {
    lost = setTimeout(() => !destroyed && events.dead(), 4000);
  });
  map.on('webglcontextrestored', () => clearTimeout(lost));

  if (interactive) {
    map.on('click', (e) => events.click(e.lngLat.lat, e.lngLat.lng));
    map.on('movestart', (e) => tracker.onMoveStart(Boolean((e as { originalEvent?: unknown }).originalEvent)));
    map.on('moveend', (e) => tracker.onMoveEnd(Boolean((e as { originalEvent?: unknown }).originalEvent)));
  }

  return {
    resize: () => tracker.resize(() => map.resize()),
    stop: () => {
      map.stop();
    },
    destroy: () => {
      destroyed = true;
      monitor.stop();
      clearTimeout(recovery);
      clearTimeout(lost);
      map.remove();
    },
    center: () => map.getCenter(),
    zoom: () => map.getZoom(),
    contains: (at) => map.getBounds().contains(toLngLat(at)),
    easeTo: ({ center: to, zoom: z, duration, offset }) => {
      const cur = map.getCenter();
      const hasOffset = Boolean(offset && (Math.abs(offset[0]) > 0.5 || Math.abs(offset[1]) > 0.5));
      const movesCenter =
        Boolean(to) &&
        (Math.abs(cur.lat - to![0]) > 1e-5 || Math.abs(cur.lng - to![1]) > 1e-5 || hasOffset);
      tracker.runProgrammatic({
        movesCenter,
        duration,
        stop: () => map.stop(),
        run: () =>
          map.easeTo({
            ...(to ? { center: toLngLat(to) } : {}),
            ...(z === undefined ? {} : { zoom: z }),
            ...(offset ? { offset } : {}),
            duration,
            easing,
          }),
      });
    },
    fit: (points, { padding, maxZoom, bearing = 0, duration }) => {
      const bounds = new maplibregl.LngLatBounds();
      points.forEach((p) => bounds.extend(toLngLat(p)));
      tracker.runProgrammatic({
        movesCenter: true,
        duration,
        stop: () => map.stop(),
        run: () => map.fitBounds(bounds, { padding, maxZoom, bearing, pitch: 0, duration, easing }),
      });
    },
    setInteractive: (on, picking) => {
      const toggle = on ? 'enable' : 'disable';
      map.dragPan[toggle]();
      map.scrollZoom[toggle]();
      map.touchZoomRotate[toggle]();
      map.keyboard[toggle]();
      // Taps never zoom: zooming is pinch, wheel and the + and − buttons.
      map.doubleClickZoom.disable();
      map.boxZoom.disable();
      if (on) map.touchZoomRotate.disableRotation();
      map.getCanvas().style.cursor = !on ? 'default' : picking ? 'crosshair' : '';
    },
    setRoute: (line) => {
      route = line;
      drawRoute();
    },
    setCircle: (next) => {
      circle = next;
      drawCircle();
    },
    setTraffic: (visible, version = 0) => {
      trafficVisible = visible;
      trafficVersion = version;
      syncTraffic();
    },
    addMarker: (element, at, anchor) => {
      const marker = new maplibregl.Marker({ element, anchor }).setLngLat(toLngLat(at)).addTo(map);
      // MapLibre's defaults ("Map marker", role=button) would put an English,
      // inert button around our own labelled content.
      element.removeAttribute('aria-label');
      element.removeAttribute('role');
      element.removeAttribute('tabindex');
      return { move: (p) => void marker.setLngLat(toLngLat(p)), remove: () => void marker.remove() };
    },
  };
}
