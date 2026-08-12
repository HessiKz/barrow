'use client';

import { useEffect, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';

interface MapProps {
  center?: [number, number];
  zoom?: number;
  className?: string;
  markers?: Array<{ lat: number; lng: number; label?: string; icon?: 'start' | 'end' | 'courier' }>;
  polyline?: [number, number][];
  distanceMeters?: number;
  onMapClick?: (lat: number, lng: number) => void;
  onMoveEnd?: (lat: number, lng: number) => void;
  picking?: boolean;
  fitPaddingBottom?: number;
  interactive?: boolean;
  /** Soft-pan map when courier marker moves */
  followCourier?: boolean;
  /** Zoom tighter on the route (courier overview) */
  fitTight?: boolean;
  /** Rotate locked map so the route reads horizontally on screen */
  orientRouteHorizontal?: boolean;
  maxFitZoom?: number;
  showRouteChip?: boolean;
}

type LeafletNS = typeof import('leaflet');
type MarkerIcon = 'start' | 'end' | 'courier';

function pinHtml(kind: 'start' | 'end', label: string) {
  const color = kind === 'start' ? '#22A45A' : '#1677bb';
  return `
    <div class="bx-pin" style="--pin:${color}">
      <div class="bx-pin-bubble">${label}</div>
      <div class="bx-pin-glyph">
        <span class="bx-pin-head"></span>
        <span class="bx-pin-shadow"></span>
      </div>
    </div>
  `;
}

function courierHtml(label = 'سفیر') {
  return `
    <div class="bx-courier-marker">
      <span class="bx-courier-marker-pulse"></span>
      <span class="bx-courier-marker-pulse is-delay"></span>
      <span class="bx-courier-marker-core">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="8" r="3.2" fill="#f8fcff"/>
          <path d="M6.5 19c.8-3.2 2.8-5 5.5-5s4.7 1.8 5.5 5" stroke="#f8fcff" stroke-width="2" stroke-linecap="round"/>
        </svg>
      </span>
      <span class="bx-courier-marker-label">${label}</span>
    </div>
  `;
}

function near(a: number, b: number, eps = 1e-7) {
  return Math.abs(a - b) < eps;
}

function markersKey(
  markers?: Array<{ lat: number; lng: number; label?: string; icon?: MarkerIcon }>,
) {
  if (!markers?.length) return '';
  return markers
    .map((m) => `${m.icon ?? 'end'}:${m.lat.toFixed(5)},${m.lng.toFixed(5)}:${m.label ?? ''}`)
    .join('|');
}

function polylineKey(polyline?: [number, number][]) {
  if (!polyline || polyline.length < 2) return '';
  // Sample ends + length — enough to detect real route changes without huge strings.
  const a = polyline[0];
  const b = polyline[polyline.length - 1];
  const mid = polyline[Math.floor(polyline.length / 2)];
  return `${polyline.length}:${a[0].toFixed(5)},${a[1].toFixed(5)}:${mid[0].toFixed(5)},${mid[1].toFixed(5)}:${b[0].toFixed(5)},${b[1].toFixed(5)}`;
}

/** Bearing degrees clockwise from north (0–360). */
function bearingDeg(a: [number, number], b: [number, number]) {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const φ1 = toRad(a[0]);
  const φ2 = toRad(b[0]);
  const Δλ = toRad(b[1] - a[1]);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** CSS rotation that lays the path sideways (shortest turn to horizontal). */
function horizontalRouteRotation(polyline: [number, number][]) {
  const a = polyline[0];
  const b = polyline[polyline.length - 1];
  const bearing = bearingDeg(a, b);
  // Align travel direction toward screen-right (90°) or screen-left (270°).
  const toRight = 90 - bearing;
  const toLeft = 270 - bearing;
  const norm = (d: number) => ((d + 540) % 360) - 180;
  return Math.abs(norm(toRight)) <= Math.abs(norm(toLeft)) ? norm(toRight) : norm(toLeft);
}

/** Zoom-in scale after rotation: undo AABB shrink, then a balanced fill boost. */
function orientedMapScale(rotDeg: number, width: number, height: number) {
  const θ = (Math.abs(rotDeg) * Math.PI) / 180;
  if (width < 1 || height < 1) return 1.14;
  if (θ < 0.02) return 1.12;
  const cos = Math.abs(Math.cos(θ));
  const sin = Math.abs(Math.sin(θ));
  const fit = Math.min(
    width / (width * cos + height * sin),
    height / (width * sin + height * cos),
  );
  const restored = fit > 0.05 ? 1 / fit : 1;
  // Between the clipped zoom-in and the too-far zoom-out.
  return Math.min(1.58, Math.max(1.1, restored * 1.08));
}

export function Map({
  center,
  zoom = 15,
  className,
  markers,
  polyline,
  distanceMeters,
  onMapClick,
  onMoveEnd,
  picking = false,
  fitPaddingBottom = 40,
  interactive = true,
  followCourier = false,
  fitTight = false,
  orientRouteHorizontal = false,
  maxFitZoom = 15,
  showRouteChip = true,
}: MapProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<import('leaflet').Map | null>(null);
  const LRef = useRef<LeafletNS | null>(null);
  const markersLayer = useRef<import('leaflet').LayerGroup | null>(null);
  const routeLayer = useRef<import('leaflet').LayerGroup | null>(null);
  const tileLayerRef = useRef<import('leaflet').TileLayer | null>(null);
  const onClickRef = useRef(onMapClick);
  const onMoveEndRef = useRef(onMoveEnd);
  onClickRef.current = onMapClick;
  onMoveEndRef.current = onMoveEnd;

  const [ready, setReady] = useState(false);
  const skipNextCenter = useRef(false);
  const fitPaddingRef = useRef(fitPaddingBottom);
  fitPaddingRef.current = fitPaddingBottom;

  const lastMarkersKey = useRef('');
  const lastPolylineKey = useRef('');
  const lastFittedPolylineKey = useRef('');
  const lastCourierPos = useRef<{ lat: number; lng: number } | null>(null);
  const lastCenterRef = useRef<[number, number] | null>(null);
  const sizeOnceRef = useRef(false);

  const softInvalidate = (map: import('leaflet').Map) => {
    // invalidateSize alone is enough; redraw() forces a full tile blink.
    map.invalidateSize({ animate: false });
  };

  useEffect(() => {
    const onStageSettled = () => {
      const map = mapInstance.current;
      if (!map) return;
      softInvalidate(map);
    };
    window.addEventListener('barrow:stage-settled', onStageSettled);
    return () => window.removeEventListener('barrow:stage-settled', onStageSettled);
  }, []);

  useEffect(() => {
    if (!mapRef.current || mapInstance.current) return;
    let cancelled = false;

    (async () => {
      const mod = await import('leaflet');
      const L = (mod.default ?? mod) as LeafletNS;
      if (cancelled || !mapRef.current) return;
      LRef.current = L;

      const map = L.map(mapRef.current, {
        center: center ?? [35.6892, 51.389],
        zoom,
        attributionControl: false,
        zoomControl: false,
        dragging: interactive,
        touchZoom: interactive,
        scrollWheelZoom: interactive,
        doubleClickZoom: interactive,
        boxZoom: interactive,
        keyboard: interactive,
        bounceAtZoomLimits: false,
        fadeAnimation: false,
        zoomAnimation: false,
        markerZoomAnimation: false,
      });

      const tiles = L.tileLayer('/api/maps/tiles/{z}/{x}/{y}', {
        maxZoom: 20,
        tileSize: 256,
        zoomOffset: 0,
        updateWhenIdle: true,
        updateWhenZooming: false,
        keepBuffer: 8,
        crossOrigin: true,
        errorTileUrl:
          'data:image/svg+xml,' +
          encodeURIComponent(
            `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect fill="#E8F0E2" width="256" height="256"/></svg>`,
          ),
      }).addTo(map);
      tileLayerRef.current = tiles;

      if (interactive) {
        map.on('click', (e: import('leaflet').LeafletMouseEvent) => {
          onClickRef.current?.(e.latlng.lat, e.latlng.lng);
        });
        map.on('moveend', () => {
          const c = map.getCenter();
          onMoveEndRef.current?.(c.lat, c.lng);
        });
      }

      mapInstance.current = map;
      markersLayer.current = L.layerGroup().addTo(map);
      routeLayer.current = L.layerGroup().addTo(map);
      if (center) lastCenterRef.current = center;
      setReady(true);

      if (interactive) {
        const c = map.getCenter();
        onMoveEndRef.current?.(c.lat, c.lng);
      }

      requestAnimationFrame(() => softInvalidate(map));
      setTimeout(() => softInvalidate(map), 200);
    })().catch((err) => console.error('map init failed', err));

    return () => {
      cancelled = true;
      mapInstance.current?.remove();
      mapInstance.current = null;
      LRef.current = null;
      markersLayer.current = null;
      routeLayer.current = null;
      tileLayerRef.current = null;
      lastMarkersKey.current = '';
      lastPolylineKey.current = '';
      lastFittedPolylineKey.current = '';
      lastCourierPos.current = null;
      lastCenterRef.current = null;
      sizeOnceRef.current = false;
      setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Center updates — only when the point actually moves.
  useEffect(() => {
    if (!mapInstance.current || !center) return;
    if (skipNextCenter.current) {
      skipNextCenter.current = false;
      lastCenterRef.current = center;
      return;
    }
    const prev = lastCenterRef.current;
    if (prev && near(prev[0], center[0], 1e-5) && near(prev[1], center[1], 1e-5)) {
      return;
    }
    if (picking && mapInstance.current.getBounds().contains(center)) {
      const cur = mapInstance.current.getCenter();
      if (near(cur.lat, center[0], 1.5e-4) && near(cur.lng, center[1], 1.5e-4)) {
        lastCenterRef.current = center;
        return;
      }
    }
    lastCenterRef.current = center;
    mapInstance.current.setView(center, zoom, { animate: false });
  }, [center, zoom, picking]);

  // Size invalidate once when sheet padding changes — not a tile redraw storm.
  useEffect(() => {
    const map = mapInstance.current;
    if (!map) return;
    map.getContainer().style.cursor = picking ? 'crosshair' : '';
    const t = window.setTimeout(() => softInvalidate(map), picking || !sizeOnceRef.current ? 80 : 0);
    sizeOnceRef.current = true;
    return () => window.clearTimeout(t);
  }, [picking, fitPaddingBottom]);

  // Markers — skip full rebuild when signature unchanged; pan courier gently.
  useEffect(() => {
    if (!ready || !mapInstance.current || !markersLayer.current || !LRef.current) return;
    const L = LRef.current;
    const map = mapInstance.current;
    const key = markersKey(markers);
    const courier = markers?.find((m) => m.icon === 'courier');

    if (key === lastMarkersKey.current) {
      if (followCourier && courier && interactive) {
        const prev = lastCourierPos.current;
        if (!prev || !near(prev.lat, courier.lat, 1e-5) || !near(prev.lng, courier.lng, 1e-5)) {
          lastCourierPos.current = { lat: courier.lat, lng: courier.lng };
          skipNextCenter.current = true;
          map.panTo([courier.lat, courier.lng], { animate: true, duration: 0.4 });
        }
      }
      return;
    }
    lastMarkersKey.current = key;

    markersLayer.current.clearLayers();
    markers?.forEach((m) => {
      if (m.icon === 'courier') {
        const icon = L.divIcon({
          html: courierHtml(m.label || 'سفیر'),
          iconSize: [72, 72],
          iconAnchor: [36, 36],
          className: 'bx-map-pin',
        });
        markersLayer.current!.addLayer(L.marker([m.lat, m.lng], { icon, zIndexOffset: 900 }));
        lastCourierPos.current = { lat: m.lat, lng: m.lng };
        return;
      }
      const kind = m.icon === 'start' ? 'start' : 'end';
      const label = m.label || (kind === 'start' ? 'مبدأ' : 'مقصد');
      const icon = L.divIcon({
        html: pinHtml(kind, label),
        iconSize: [58, 50],
        iconAnchor: [29, 48],
        className: 'bx-map-pin',
      });
      markersLayer.current!.addLayer(L.marker([m.lat, m.lng], { icon, interactive: false }));
    });

    if (followCourier && courier && interactive) {
      skipNextCenter.current = true;
      map.panTo([courier.lat, courier.lng], { animate: true, duration: 0.4 });
    }
  }, [markers, ready, followCourier, interactive]);

  // Route — fit bounds only when geometry actually changes.
  useEffect(() => {
    if (!ready || !mapInstance.current || !routeLayer.current || !LRef.current) return;
    const L = LRef.current;
    const map = mapInstance.current;
    const key = polylineKey(polyline);

    if (!polyline || polyline.length < 2) {
      if (lastPolylineKey.current !== '') {
        routeLayer.current.clearLayers();
        lastPolylineKey.current = '';
        lastFittedPolylineKey.current = '';
      }
      return;
    }

    if (key !== lastPolylineKey.current) {
      lastPolylineKey.current = key;
      routeLayer.current.clearLayers();

      const outline = L.polyline(polyline, {
        color: '#ffffff',
        weight: 8,
        opacity: 0.95,
        lineJoin: 'round',
        lineCap: 'round',
        interactive: false,
      });
      const routeLine = L.polyline(polyline, {
        color: '#1677bb',
        weight: 5,
        opacity: 1,
        lineJoin: 'round',
        lineCap: 'round',
        interactive: false,
      });
      routeLayer.current.addLayer(outline);
      routeLayer.current.addLayer(routeLine);

      if (distanceMeters && showRouteChip) {
        const midIdx = Math.floor(polyline.length / 2);
        const midPt = polyline[midIdx];
        const km = (distanceMeters / 1000).toFixed(1);
        const mins = Math.max(1, Math.round(distanceMeters / 80));
        routeLayer.current.addLayer(
          L.marker([midPt[0], midPt[1]], {
            icon: L.divIcon({
              html: `<div class="bx-route-chip">${km} کیلومتر · ${mins} دقیقه</div>`,
              iconSize: [150, 32],
              iconAnchor: [75, 16],
              className: 'bx-map-pin',
            }),
            interactive: false,
          }),
        );
      }
    }

    if (key === lastFittedPolylineKey.current) return;
    lastFittedPolylineKey.current = key;

    const size = map.getSize();
    const sizeY = size.y || 600;
    const sizeX = size.x || 360;
    // Tight framing so the route reads large; nudge down for pin bubbles + header.
    const oriented = orientRouteHorizontal && !interactive;
    const padBottom = fitTight
      ? Math.min(fitPaddingRef.current, oriented ? 38 : 40)
      : Math.min(fitPaddingRef.current, Math.max(120, Math.round(sizeY * 0.36)));
    const padX = fitTight ? (oriented ? 28 : 52) : 24;
    const padTop = fitTight ? (oriented ? 72 : 64) : 88;
    const pad = fitTight ? (oriented ? 0.012 : 0.015) : 0.08;
    const zoomCap = fitTight
      ? Math.max(maxFitZoom, oriented ? 17.5 : 17)
      : maxFitZoom;

    const fit = () => {
      softInvalidate(map);
      skipNextCenter.current = true;
      try {
        map.fitBounds(L.latLngBounds(polyline).pad(pad), {
          paddingTopLeft: [padX, padTop],
          paddingBottomRight: [padX, padBottom],
          maxZoom: zoomCap,
          animate: false,
        });
      } catch {
        /* ignore */
      }

      if (oriented && shellRef.current) {
        const rot = horizontalRouteRotation(polyline);
        const mapSize = map.getSize();
        const scale = orientedMapScale(rot, mapSize.x || sizeX, mapSize.y || sizeY);
        shellRef.current.style.setProperty('--map-orient-rot', `${rot}deg`);
        shellRef.current.style.setProperty('--map-orient-scale', String(scale));
        // Shift framed route down + right so start/end labels stay readable.
        shellRef.current.style.setProperty('--map-orient-x', '14px');
        shellRef.current.style.setProperty('--map-orient-y', '16px');
        shellRef.current.classList.add('is-oriented');
        softInvalidate(map);
      } else if (shellRef.current) {
        shellRef.current.classList.remove('is-oriented');
        shellRef.current.style.removeProperty('--map-orient-rot');
        shellRef.current.style.removeProperty('--map-orient-scale');
        shellRef.current.style.removeProperty('--map-orient-x');
        shellRef.current.style.removeProperty('--map-orient-y');
        softInvalidate(map);
      }
    };

    requestAnimationFrame(fit);
    const t = window.setTimeout(fit, 160);
    return () => window.clearTimeout(t);
  }, [polyline, ready, distanceMeters, fitPaddingBottom, fitTight, orientRouteHorizontal, interactive, maxFitZoom, showRouteChip]);

  return (
    <>
      <div
        ref={shellRef}
        className={`map-shell h-full w-full ${picking ? 'is-picking' : ''} ${!interactive ? 'is-locked' : ''} ${className ?? ''}`}
        style={{ height: '100%', width: '100%' }}
      >
        <div ref={mapRef} className="map-root" />
      </div>
      <style>{`
        .map-shell {
          overflow: hidden;
          position: relative;
        }
        .map-shell,
        .map-shell .map-root,
        .map-shell .leaflet-container {
          height: 100% !important;
          width: 100% !important;
          background: #E8F0E2 !important;
          font-family: 'Vazirmatn', Tahoma, sans-serif !important;
          z-index: 0;
        }
        .map-shell.is-oriented .map-root {
          transform:
            translate(var(--map-orient-x, 0px), var(--map-orient-y, 0px))
            rotate(var(--map-orient-rot, 0deg))
            scale(var(--map-orient-scale, 1.08));
          transform-origin: center center;
          will-change: transform;
        }
        /* Keep labels/pins readable while the route itself is laid horizontal.
           Anchor pin counter-rotate at the tip (leaflet iconAnchor) so the
           bubble does not swing off-screen to the side. */
        .map-shell.is-oriented .bx-pin,
        .map-shell.is-oriented .bx-courier-marker,
        .map-shell.is-oriented .bx-route-chip {
          transform: rotate(calc(var(--map-orient-rot, 0deg) * -1));
          transform-origin: center center;
        }
        .map-shell.is-oriented .bx-pin {
          transform-origin: 50% 100%;
        }
        .map-shell img.leaflet-tile {
          max-width: none !important;
          max-height: none !important;
          width: 256px !important;
          height: 256px !important;
        }
        .map-shell.is-picking .leaflet-container { cursor: crosshair !important; }
        .map-shell.is-locked,
        .map-shell.is-locked .leaflet-container {
          pointer-events: none !important;
          touch-action: none !important;
          cursor: default !important;
        }
        .map-shell .leaflet-control-zoom,
        .map-shell .leaflet-control-attribution { display: none !important; }
        .map-shell .bx-map-pin {
          background: transparent !important;
          border: none !important;
        }
        .bx-pin {
          width: 58px;
          display: flex;
          flex-direction: column;
          align-items: center;
          font-family: 'Vazirmatn', Tahoma, sans-serif;
          pointer-events: none;
        }
        .bx-pin-bubble {
          margin-bottom: 3px;
          padding: 3px 8px;
          border-radius: 999px;
          background: #1C1915;
          color: #f8fcff;
          font-size: 9.5px;
          font-weight: 800;
          letter-spacing: -0.01em;
          line-height: 1.2;
          white-space: nowrap;
          box-shadow: 0 3px 10px rgba(0,0,0,.18);
        }
        .bx-pin-glyph {
          position: relative;
          width: 20px;
          height: 26px;
          display: flex;
          justify-content: center;
        }
        .bx-pin-head {
          width: 16px;
          height: 16px;
          border-radius: 50% 50% 50% 0;
          transform: rotate(-45deg);
          background: var(--pin, #1677bb);
          border: 2px solid #fff;
          box-shadow: 0 2px 8px rgba(0,0,0,.2);
        }
        .bx-pin-shadow {
          position: absolute;
          bottom: 0;
          width: 6px;
          height: 3px;
          border-radius: 50%;
          background: rgba(0,0,0,.22);
          filter: blur(1px);
        }
        .bx-courier-marker {
          position: relative;
          width: 72px;
          height: 72px;
          display: grid;
          place-items: center;
          pointer-events: none;
          font-family: 'Vazirmatn', Tahoma, sans-serif;
        }
        .bx-courier-marker-pulse {
          position: absolute;
          width: 28px;
          height: 28px;
          border-radius: 50%;
          background: rgba(22, 119, 187, 0.28);
          animation: bxCourierPulse 2s ease-out infinite;
        }
        .bx-courier-marker-pulse.is-delay { animation-delay: 0.7s; }
        .bx-courier-marker-core {
          position: relative;
          z-index: 2;
          width: 34px;
          height: 34px;
          border-radius: 50%;
          display: grid;
          place-items: center;
          background: linear-gradient(145deg, #359fe0, #1677bb);
          border: 3px solid #fff;
          box-shadow: 0 4px 14px rgba(22, 119, 187, 0.45);
        }
        .bx-courier-marker-label {
          position: absolute;
          z-index: 3;
          bottom: 2px;
          padding: 2px 8px;
          border-radius: 999px;
          background: #12354d;
          color: #f8fcff;
          font-size: 10px;
          font-weight: 800;
          line-height: 1.3;
          white-space: nowrap;
          box-shadow: 0 2px 8px rgba(0,0,0,.2);
        }
        @keyframes bxCourierPulse {
          0% { transform: scale(0.7); opacity: 0.85; }
          100% { transform: scale(2.4); opacity: 0; }
        }
        .bx-route-chip {
          background: #1C1915;
          color: #f8fcff;
          padding: 6px 12px;
          border-radius: 999px;
          font-family: 'Vazirmatn', Tahoma, sans-serif;
          font-size: 0.72rem;
          font-weight: 700;
          white-space: nowrap;
          box-shadow: 0 3px 12px rgba(0,0,0,0.2);
          border: 1px solid rgba(255,255,255,.08);
        }
      `}</style>
    </>
  );
}

export default Map;
