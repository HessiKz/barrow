/**
 * DOM renderer (Leaflet) for devices without WebGL, so the map is never blank
 * and picking a point still works. Loaded only when needed.
 */
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { EngineOptions, LatLng, MapEngine } from './engine';
import { monitorTiles } from './monitor';
import { createMoveTracker } from './move-tracker';
import { RASTER_TILES } from './style';
import { MAP_COLORS as C } from './theme';

// Leaflet zoom levels are for 256px tiles, one above MapLibre's.
const OFFSET = 1;

export function createRasterEngine({ container, center, zoom, interactive, events }: EngineOptions): MapEngine {
  const map = L.map(container, {
    center,
    zoom: zoom + OFFSET,
    zoomControl: false,
    attributionControl: false,
    doubleClickZoom: false,
    boxZoom: false,
    dragging: interactive,
    scrollWheelZoom: interactive,
    touchZoom: interactive,
    keyboard: interactive,
  });
  const monitor = monitorTiles(
    () => {
      events.painted();
      events.offline(true);
    },
    undefined,
    () => container.clientWidth === 0 || container.clientHeight === 0,
  );
  L.tileLayer(RASTER_TILES, { maxZoom: 19 })
    .on('tileload', () => {
      monitor.ok();
      events.offline(false);
      events.painted();
    })
    .on('tileerror', () => monitor.error())
    .addTo(map);

  const tracker = createMoveTracker({
    interactive,
    onStart: () => events.moveStart(),
    onEnd: (lat, lng) => events.moveEnd(lat, lng),
    getCenter: () => map.getCenter(),
  });

  if (interactive) {
    map.on('click', (e) => events.click(e.latlng.lat, e.latlng.lng));
    map.on('dragstart', () => tracker.onMoveStart(true));
    map.on('movestart', () => tracker.onMoveStart(false));
    map.on('moveend', () => tracker.onMoveEnd(false));
  }

  map.on('zoomend', () => events.zoomEnd(map.getZoom() - OFFSET));

  const overlay = L.layerGroup().addTo(map);
  let routeLayers: L.Layer[] = [];
  let circleLayer: L.Layer | null = null;
  let alive = true;

  queueMicrotask(() => {
    if (!alive) return;
    events.basemap('raster');
    events.ready();
  });

  const seconds = (ms: number) => ({ animate: ms > 0, duration: ms / 1000 });

  return {
    resize: () => tracker.resize(() => map.invalidateSize()),
    stop: () => {
      map.stop();
    },
    destroy: () => {
      alive = false;
      monitor.stop();
      map.remove();
    },
    center: () => map.getCenter(),
    zoom: () => map.getZoom() - OFFSET,
    contains: (at) => map.getBounds().contains(at),
    easeTo: ({ center: to, zoom: z, duration, offset }) => {
      const level = z === undefined ? map.getZoom() : Math.round(z + OFFSET);
      const cur = map.getCenter();
      const hasOffset = Boolean(offset && (Math.abs(offset[0]) > 0.5 || Math.abs(offset[1]) > 0.5));
      const movesCenter =
        Boolean(to) &&
        (Math.abs(cur.lat - to![0]) > 1e-5 || Math.abs(cur.lng - to![1]) > 1e-5 || hasOffset);
      tracker.runProgrammatic({
        movesCenter,
        duration,
        stop: () => map.stop(),
        run: () => {
          let target = L.latLng(to ?? cur);
          if (to && offset) target = map.unproject(map.project(target, level).subtract(offset), level);
          map.setView(target, level, seconds(duration));
        },
      });
    },
    fit: (points, { padding, maxZoom, duration }) => {
      tracker.runProgrammatic({
        movesCenter: true,
        duration,
        stop: () => map.stop(),
        run: () =>
          void map.fitBounds(L.latLngBounds(points), {
            paddingTopLeft: [padding.left, padding.top],
            paddingBottomRight: [padding.right, padding.bottom],
            maxZoom: Math.floor(maxZoom + OFFSET),
            ...seconds(duration),
          }),
      });
    },
    setInteractive: (on) => {
      for (const handler of [map.dragging, map.scrollWheelZoom, map.touchZoom, map.keyboard]) {
        if (on) handler.enable();
        else handler.disable();
      }
    },
    setRoute: (line: LatLng[] | null) => {
      routeLayers.forEach((l) => overlay.removeLayer(l));
      routeLayers = line
        ? [
            [C.routeCasing, 13],
            [C.route, 7],
          ].map(([color, weight]) =>
            L.polyline(line, { color: color as string, weight: weight as number, lineCap: 'butt', lineJoin: 'miter', interactive: false }),
          )
        : [];
      routeLayers.forEach((l) => overlay.addLayer(l));
    },
    setCircle: (circle) => {
      if (circleLayer) overlay.removeLayer(circleLayer);
      circleLayer = circle
        ? L.circle([circle.lat, circle.lng], {
            radius: circle.radiusM,
            color: C.accentDeep,
            weight: 1.5,
            dashArray: '4 4',
            fillColor: C.sky,
            fillOpacity: 0.14,
            interactive: false,
          })
        : null;
      if (circleLayer) overlay.addLayer(circleLayer);
    },
    addMarker: (element, at, anchor) => {
      const holder = document.createElement('div');
      holder.style.cssText = `position:absolute;transform:translate(-50%,${anchor === 'bottom' ? '-100%' : '-50%'})`;
      holder.appendChild(element);
      const marker = L.marker(at, {
        icon: L.divIcon({ html: holder, className: 'bx-raster-marker', iconSize: [0, 0] }),
        interactive: false,
        keyboard: false,
      }).addTo(map);
      return { move: (p) => void marker.setLatLng(p), remove: () => void marker.remove() };
    },
  };
}
