'use client';

import { useEffect, useRef, useState } from 'react';
import maplibregl from '@neshan-maps-platform/maplibre-sdk';
import '@neshan-maps-platform/maplibre-sdk/style.css';
import { useOptionalLocation } from '@/components/geo/LocationProvider';
import { requestPosition } from '@/lib/geo/location';
import { applyBarrowMapPaint, NESHAN_STYLE } from '@/lib/maps/neshan';
import { MapSkeleton } from '@/components/shared/MapSkeleton';

interface MapProps {
  center?: [number, number];
  zoom?: number;
  className?: string;
  markers?: Array<{ lat: number; lng: number; label?: string; icon?: 'start' | 'end' | 'courier' }>;
  polyline?: [number, number][];
  distanceMeters?: number;
  durationSec?: number;
  onMapClick?: (lat: number, lng: number) => void;
  onMoveEnd?: (lat: number, lng: number) => void;
  onMoveStart?: () => void;
  picking?: boolean;
  fitPaddingBottom?: number;
  interactive?: boolean;
  /** Soft-pan map when courier marker moves */
  followCourier?: boolean;
  /** Zoom tighter on the route (courier overview) */
  fitTight?: boolean;
  /** Rotate camera so the route reads left–right (courier overview) */
  orientRouteHorizontal?: boolean;
  maxFitZoom?: number;
  showRouteChip?: boolean;
  /** Show a control that pans to the device location. Defaults to interactive maps. */
  showLocate?: boolean;
  onLocate?: (lat: number, lng: number) => void;
  /** Shaded search radius around a point (courier radar). */
  circle?: { lat: number; lng: number; radiusM: number } | null;
  /** Smoothly frame these [lat, lng] points whenever the set changes. */
  fitPoints?: [number, number][];
}

type MarkerIcon = 'start' | 'end' | 'courier';

const NESHAN_KEY = process.env.NEXT_PUBLIC_NESHAN_API_KEY || '';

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
  const a = polyline[0];
  const b = polyline[polyline.length - 1];
  const mid = polyline[Math.floor(polyline.length / 2)];
  return `${polyline.length}:${a[0].toFixed(5)},${a[1].toFixed(5)}:${mid[0].toFixed(5)},${mid[1].toFixed(5)}:${b[0].toFixed(5)},${b[1].toFixed(5)}`;
}

function toLngLat(center: [number, number]): [number, number] {
  // App uses [lat, lng]; MapLibre uses [lng, lat].
  return [center[1], center[0]];
}

/** Geographic bearing 0–360 clockwise from north. */
function bearingDeg(a: [number, number], b: [number, number]) {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const φ1 = toRad(a[0]);
  const φ2 = toRad(b[0]);
  const Δλ = toRad(b[1] - a[1]);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/**
 * MapLibre bearing that lays the route horizontally.
 * Bearing = compass direction that points "up" on screen.
 */
function horizontalMapBearing(polyline: [number, number][]) {
  const a = polyline[0];
  const b = polyline[polyline.length - 1];
  const travel = bearingDeg(a, b);
  // Travel to screen-right ⇒ up = travel − 90°; to screen-left ⇒ up = travel + 90°.
  const toRight = ((travel - 90) % 360 + 360) % 360;
  const toLeft = ((travel + 90) % 360 + 360) % 360;
  const norm = (d: number) => ((d + 540) % 360) - 180;
  return Math.abs(norm(toRight)) <= Math.abs(norm(toLeft)) ? toRight : toLeft;
}

export function Map({
  center,
  zoom = 15,
  className,
  markers,
  polyline,
  distanceMeters,
  durationSec,
  onMapClick,
  onMoveEnd,
  onMoveStart,
  picking = false,
  fitPaddingBottom = 40,
  interactive = true,
  followCourier = false,
  fitTight = false,
  orientRouteHorizontal = false,
  maxFitZoom = 15,
  showRouteChip = true,
  showLocate,
  onLocate,
  circle,
  fitPoints,
}: MapProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<maplibregl.Map | null>(null);
  const markerObjs = useRef<maplibregl.Marker[]>([]);
  const chipMarker = useRef<maplibregl.Marker | null>(null);
  const onClickRef = useRef(onMapClick);
  const onMoveEndRef = useRef(onMoveEnd);
  const onMoveStartRef = useRef(onMoveStart);
  onMoveStartRef.current = onMoveStart;
  const onLocateRef = useRef(onLocate);
  onClickRef.current = onMapClick;
  onMoveEndRef.current = onMoveEnd;
  onLocateRef.current = onLocate;
  const loc = useOptionalLocation();
  const locateEnabled = showLocate ?? interactive;
  const [locBusy, setLocBusy] = useState(false);
  const [locHint, setLocHint] = useState('');
  const [bootKey, setBootKey] = useState(0);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading');

  const [ready, setReady] = useState(false);
  const skipNextCenter = useRef(false);
  const fitPaddingRef = useRef(fitPaddingBottom);
  fitPaddingRef.current = fitPaddingBottom;

  const lastMarkersKey = useRef('');
  const lastPolylineKey = useRef('');
  const lastFittedPolylineKey = useRef('');
  const lastCourierPos = useRef<{ lat: number; lng: number } | null>(null);
  const lastCenterRef = useRef<[number, number] | null>(null);
  const lastZoomRef = useRef(zoom);
  const lastFitPointsKey = useRef('');
  const sizeOnceRef = useRef(false);

  const softResize = (map: maplibregl.Map) => {
    map.resize();
  };

  useEffect(() => {
    const onStageSettled = () => {
      const map = mapInstance.current;
      if (!map) return;
      softResize(map);
    };
    window.addEventListener('barrow:stage-settled', onStageSettled);
    return () => window.removeEventListener('barrow:stage-settled', onStageSettled);
  }, []);

  useEffect(() => {
    if (!mapRef.current) return;
    if (!NESHAN_KEY) {
      console.error('NEXT_PUBLIC_NESHAN_API_KEY missing — Persian basemap unavailable');
      return;
    }

    let cancelled = false;
    setPhase('loading');
    setReady(false);

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: mapRef.current,
        style: NESHAN_STYLE,
        center: toLngLat(center ?? [35.6892, 51.389]),
        zoom,
        apiKey: NESHAN_KEY,
        attributionControl: false,
        logoPosition: 'bottom-left',
        copyRightPosition: 'bottom-right',
        interactive,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        fadeDuration: 0,
      });
    } catch {
      setPhase('error');
      return;
    }

    mapInstance.current = map;
    if (center) lastCenterRef.current = center;

    const onClick = (e: maplibregl.MapMouseEvent) => {
      onClickRef.current?.(e.lngLat.lat, e.lngLat.lng);
    };
    const onMove = () => {
      const c = map.getCenter();
      onMoveEndRef.current?.(c.lat, c.lng);
    };
    const onStart = () => onMoveStartRef.current?.();

    if (interactive) {
      map.on('click', onClick);
      map.on('movestart', onStart);
      map.on('moveend', onMove);
    }

    const hang = window.setTimeout(() => {
      if (!cancelled && !map.loaded()) setPhase('error');
    }, 15000);

    map.once('load', () => {
      window.clearTimeout(hang);
      if (cancelled) return;
      try {
        applyBarrowMapPaint(map);
      } catch (err) {
        console.warn('barrow map paint skipped', err);
      }
      setReady(true);
      softResize(map);
      if (interactive) {
        const c = map.getCenter();
        onMoveEndRef.current?.(c.lat, c.lng);
      }
    });
    map.once('idle', () => {
      if (!cancelled) setPhase('ready');
    });

    return () => {
      cancelled = true;
      window.clearTimeout(hang);
      map.off('click', onClick);
      map.off('movestart', onStart);
      map.off('moveend', onMove);
      markerObjs.current.forEach((m) => m.remove());
      markerObjs.current = [];
      chipMarker.current?.remove();
      chipMarker.current = null;
      map.remove();
      mapInstance.current = null;
      lastMarkersKey.current = '';
      lastPolylineKey.current = '';
      lastFittedPolylineKey.current = '';
      lastCourierPos.current = null;
      lastCenterRef.current = null;
      sizeOnceRef.current = false;
      setReady(false);
    };
    // First paint uses the mount center/zoom; later moves go through the dedicated effects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bootKey]);

  useEffect(() => {
    const map = mapInstance.current;
    if (!map) return;
    try {
      if (interactive) {
        map.dragPan.enable();
        map.scrollZoom.enable();
        // Taps never zoom: zooming is pinch / wheel / the +− buttons only.
        map.doubleClickZoom.disable();
        map.touchZoomRotate.enable();
        map.touchZoomRotate.disableRotation();
        map.boxZoom.disable();
        map.getCanvas().style.cursor = picking ? 'crosshair' : '';
      } else {
        map.dragPan.disable();
        map.scrollZoom.disable();
        map.doubleClickZoom.disable();
        map.touchZoomRotate.disable();
        map.boxZoom.disable();
        map.keyboard.disable();
        map.getCanvas().style.cursor = 'default';
      }
    } catch {
      /* map may be mid-destroy */
    }
    const t = window.setTimeout(() => softResize(map), picking || !sizeOnceRef.current ? 80 : 0);
    sizeOnceRef.current = true;
    return () => window.clearTimeout(t);
  }, [picking, fitPaddingBottom, interactive]);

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
    if (picking) {
      const b = mapInstance.current.getBounds();
      if (b.contains(toLngLat(center))) {
        const cur = mapInstance.current.getCenter();
        if (near(cur.lat, center[0], 1.5e-4) && near(cur.lng, center[1], 1.5e-4)) {
          lastCenterRef.current = center;
          return;
        }
      }
    }
    lastCenterRef.current = center;
    const zoomChanged = lastZoomRef.current !== zoom;
    lastZoomRef.current = zoom;
    const map = mapInstance.current;
    const target = toLngLat(center);
    const far = !map.getBounds().contains(target);
    // Keep the user's zoom unless the caller explicitly asks for a new one.
    map.easeTo({
      center: target,
      ...(zoomChanged ? { zoom } : {}),
      duration: far ? 700 : 450,
      easing: (t) => 1 - Math.pow(1 - t, 3),
    });
  }, [center, zoom, picking]);

  useEffect(() => {
    if (!ready || !mapInstance.current) return;
    const map = mapInstance.current;
    const sourceId = 'bx-radius';
    const clear = () => {
      if (map.getLayer('bx-radius-fill')) map.removeLayer('bx-radius-fill');
      if (map.getLayer('bx-radius-line')) map.removeLayer('bx-radius-line');
      if (map.getSource(sourceId)) map.removeSource(sourceId);
    };
    if (!circle) {
      clear();
      return;
    }
    const steps = 72;
    const latR = circle.radiusM / 111_320;
    const lngR = circle.radiusM / (111_320 * Math.cos((circle.lat * Math.PI) / 180));
    const ring: [number, number][] = [];
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      ring.push([circle.lng + lngR * Math.cos(a), circle.lat + latR * Math.sin(a)]);
    }
    const data: GeoJSON.Feature = {
      type: 'Feature',
      properties: {},
      geometry: { type: 'Polygon', coordinates: [ring] },
    };
    const existing = map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined;
    if (existing) {
      existing.setData(data);
      return;
    }
    map.addSource(sourceId, { type: 'geojson', data });
    map.addLayer({
      id: 'bx-radius-fill',
      type: 'fill',
      source: sourceId,
      paint: { 'fill-color': '#1677bb', 'fill-opacity': 0.08 },
    });
    map.addLayer({
      id: 'bx-radius-line',
      type: 'line',
      source: sourceId,
      paint: { 'line-color': '#1677bb', 'line-width': 1.5, 'line-opacity': 0.55, 'line-dasharray': [2, 2] },
    });
  }, [circle, ready]);

  useEffect(() => {
    if (!ready || !mapInstance.current || !fitPoints || fitPoints.length === 0) return;
    const key = fitPoints.map(([a, b]) => `${a.toFixed(5)},${b.toFixed(5)}`).join('|');
    if (key === lastFitPointsKey.current) return;
    lastFitPointsKey.current = key;
    const map = mapInstance.current;
    if (fitPoints.length === 1) {
      map.easeTo({ center: toLngLat(fitPoints[0]), zoom: Math.max(map.getZoom(), 15), duration: 650 });
      return;
    }
    const bounds = new maplibregl.LngLatBounds();
    fitPoints.forEach(([lat, lng]) => bounds.extend([lng, lat]));
    map.fitBounds(bounds, {
      padding: { top: 90, bottom: Math.max(60, fitPaddingRef.current), left: 48, right: 48 },
      maxZoom: maxFitZoom,
      duration: 750,
      easing: (t) => 1 - Math.pow(1 - t, 3),
    });
  }, [fitPoints, ready, maxFitZoom]);

  useEffect(() => {
    if (!ready || !mapInstance.current) return;
    const map = mapInstance.current;
    const key = markersKey(markers);
    const courier = markers?.find((m) => m.icon === 'courier');

    if (key === lastMarkersKey.current) {
      if (followCourier && courier && interactive) {
        const prev = lastCourierPos.current;
        if (!prev || !near(prev.lat, courier.lat, 1e-5) || !near(prev.lng, courier.lng, 1e-5)) {
          lastCourierPos.current = { lat: courier.lat, lng: courier.lng };
          skipNextCenter.current = true;
          map.easeTo({ center: [courier.lng, courier.lat], duration: 400 });
        }
      }
      return;
    }
    lastMarkersKey.current = key;

    markerObjs.current.forEach((m) => m.remove());
    markerObjs.current = [];

    markers?.forEach((m) => {
      const el = document.createElement('div');
      if (m.icon === 'courier') {
        el.innerHTML = courierHtml(m.label || 'سفیر');
        const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat([m.lng, m.lat])
          .addTo(map);
        markerObjs.current.push(marker);
        lastCourierPos.current = { lat: m.lat, lng: m.lng };
        return;
      }
      const kind = m.icon === 'start' ? 'start' : 'end';
      const label = m.label || (kind === 'start' ? 'مبدأ' : 'مقصد');
      el.innerHTML = pinHtml(kind, label);
      const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([m.lng, m.lat])
        .addTo(map);
      markerObjs.current.push(marker);
    });

    if (followCourier && courier && interactive) {
      skipNextCenter.current = true;
      map.easeTo({ center: [courier.lng, courier.lat], duration: 400 });
    }
  }, [markers, ready, followCourier, interactive]);

  useEffect(() => {
    if (!ready || !mapInstance.current) return;
    const map = mapInstance.current;
    const key = polylineKey(polyline);
    const chipKey =
      showRouteChip && distanceMeters
        ? `${distanceMeters}:${durationSec ?? ''}`
        : '';
    const renderKey = `${key}|${chipKey}`;

    const clearRoute = () => {
      if (map.getLayer('bx-route-line')) map.removeLayer('bx-route-line');
      if (map.getLayer('bx-route-casing')) map.removeLayer('bx-route-casing');
      if (map.getLayer('bx-route-shadow')) map.removeLayer('bx-route-shadow');
      if (map.getSource('bx-route')) map.removeSource('bx-route');
      chipMarker.current?.remove();
      chipMarker.current = null;
    };

    if (!polyline || polyline.length < 2) {
      if (lastPolylineKey.current !== '') {
        clearRoute();
        lastPolylineKey.current = '';
        lastFittedPolylineKey.current = '';
      }
      return;
    }

    if (renderKey !== lastPolylineKey.current) {
      lastPolylineKey.current = renderKey;
      clearRoute();

      const coords = polyline.map(([lat, lng]) => [lng, lat]);
      map.addSource('bx-route', {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: coords },
        },
      });
      map.addLayer({
        id: 'bx-route-shadow',
        type: 'line',
        source: 'bx-route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#0b1f2e', 'line-width': 16, 'line-opacity': 0.16 },
      });
      map.addLayer({
        id: 'bx-route-casing',
        type: 'line',
        source: 'bx-route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 12, 'line-opacity': 1 },
      });
      map.addLayer({
        id: 'bx-route-line',
        type: 'line',
        source: 'bx-route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#1677bb', 'line-width': 6, 'line-opacity': 1 },
      });

      if (distanceMeters && showRouteChip) {
        const midIdx = Math.floor(polyline.length / 2);
        const midPt = polyline[midIdx];
        const km = (distanceMeters / 1000).toFixed(1);
        const mins =
          typeof durationSec === 'number' && Number.isFinite(durationSec)
            ? Math.max(1, Math.round(durationSec / 60))
            : null;
        const el = document.createElement('div');
        el.innerHTML = `<div class="bx-route-chip">${km} کیلومتر${mins ? ` · ${mins} دقیقه` : ''}</div>`;
        chipMarker.current = new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat([midPt[1], midPt[0]])
          .addTo(map);
      }
    }

    const oriented = orientRouteHorizontal && !interactive;
    const fitKey = `${key}|h:${oriented ? '1' : '0'}`;
    if (fitKey === lastFittedPolylineKey.current) return;
    lastFittedPolylineKey.current = fitKey;

    const padBottom = fitTight
      ? Math.max(0, fitPaddingRef.current)
      : Math.min(fitPaddingRef.current, Math.max(120, Math.round((map.getContainer().clientHeight || 600) * 0.36)));
    const padX = fitTight ? (oriented ? 48 : 40) : 24;
    const padTop = fitTight ? (oriented ? 72 : 80) : 88;
    const zoomCap = fitTight ? Math.min(maxFitZoom, oriented ? 16.5 : 17) : maxFitZoom;
    const bearing = oriented ? horizontalMapBearing(polyline) : 0;

    const bounds = new maplibregl.LngLatBounds();
    polyline.forEach(([lat, lng]) => bounds.extend([lng, lat]));

    const fit = () => {
      softResize(map);
      skipNextCenter.current = true;
      try {
        map.fitBounds(bounds, {
          padding: { top: padTop, bottom: padBottom, left: padX, right: padX },
          maxZoom: zoomCap,
          bearing,
          pitch: 0,
          duration: 0,
        });
      } catch {
        /* ignore */
      }
      softResize(map);
    };

    requestAnimationFrame(fit);
    const t = window.setTimeout(fit, 160);
    return () => window.clearTimeout(t);
  }, [
    polyline,
    ready,
    distanceMeters,
    durationSec,
    fitPaddingBottom,
    fitTight,
    orientRouteHorizontal,
    interactive,
    maxFitZoom,
    showRouteChip,
  ]);

  const retry = () => {
    setPhase('loading');
    setBootKey((k) => k + 1);
  };

  const zoomBy = (delta: number) => {
    const map = mapInstance.current;
    if (!map) return;
    map.easeTo({ zoom: map.getZoom() + delta, duration: 220 });
  };

  return (
    <>
      <div
        className={`map-shell h-full w-full ${picking ? 'is-picking' : ''} ${!interactive ? 'is-locked' : ''} ${phase === 'ready' ? 'is-ready' : ''} ${className ?? ''}`}
        style={{ height: '100%', width: '100%' }}
        role="region"
        aria-label="نقشه"
      >
        <div ref={mapRef} className="map-root" />
        {phase === 'loading' && NESHAN_KEY ? <MapSkeleton /> : null}
        {!NESHAN_KEY ? (
          <div className="bx-map-missing-key">کلید نقشه نشان تنظیم نشده</div>
        ) : null}
        {phase === 'error' ? (
          <div className="bx-map-error" role="alert">
            <p>بارگذاری نقشه با مشکل مواجه شد</p>
            <button type="button" className="bx-map-retry" onClick={retry}>
              تلاش مجدد
            </button>
          </div>
        ) : null}
        {locateEnabled || interactive ? (
          <div className="bx-map-tools">
            {interactive ? (
              <div className="bx-map-zoom" role="group" aria-label="بزرگنمایی نقشه">
                <button type="button" className="bx-map-tool" aria-label="بزرگنمایی" onClick={() => zoomBy(1)}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
                    <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                </button>
                <button type="button" className="bx-map-tool" aria-label="کوچک‌نمایی" onClick={() => zoomBy(-1)}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
                    <path d="M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                </button>
              </div>
            ) : null}
            {locateEnabled ? (
              <button
                type="button"
                className={`bx-map-tool bx-map-locate${locBusy ? ' is-busy' : ''}`}
                aria-label="موقعیت من"
                title="موقعیت من"
                disabled={locBusy}
                onClick={async () => {
                  setLocHint('');
                  setLocBusy(true);
                  try {
                    const coords = loc ? await loc.request() : await requestPosition();
                    if (!coords) {
                      setLocHint('دسترسی موقعیت داده نشد');
                      return;
                    }
                    const map = mapInstance.current;
                    if (map) {
                      skipNextCenter.current = true;
                      map.easeTo({
                        center: [coords.lng, coords.lat],
                        zoom: Math.max(map.getZoom(), 16),
                        duration: 650,
                      });
                    }
                    onLocateRef.current?.(coords.lat, coords.lng);
                  } catch {
                    setLocHint('دسترسی موقعیت داده نشد');
                  } finally {
                    setLocBusy(false);
                  }
                }}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
                  <circle cx="12" cy="12" r="3.1" fill="currentColor" />
                  <path d="M12 3v2.4M12 18.6V21M3 12h2.4M18.6 12H21" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                  <circle cx="12" cy="12" r="7.2" stroke="currentColor" strokeWidth="1.8" />
                </svg>
              </button>
            ) : null}
          </div>
        ) : null}
        {locHint ? <div className="bx-map-locate-hint">{locHint}</div> : null}
      </div>
      <style>{`
        .map-shell {
          overflow: hidden;
          position: relative;
          background: var(--cream-100, #eff8ff);
        }
        .map-shell,
        .map-shell .map-root {
          height: 100% !important;
          width: 100% !important;
          font-family: 'Vazirmatn', Tahoma, sans-serif !important;
        }
        .map-shell .map-root,
        .map-shell .maplibregl-map,
        .map-shell .maplibregl-canvas-container,
        .map-shell canvas.maplibregl-canvas {
          height: 100% !important;
          width: 100% !important;
        }
        .map-shell .maplibregl-canvas-container {
          opacity: 0;
          transition: opacity 280ms cubic-bezier(0.22, 1, 0.36, 1);
        }
        .map-shell.is-ready .maplibregl-canvas-container {
          opacity: 1;
        }
        .map-shell.is-locked,
        .map-shell.is-locked .maplibregl-canvas {
          pointer-events: none !important;
          touch-action: none !important;
          cursor: default !important;
        }
        .map-shell.is-picking .maplibregl-canvas {
          cursor: crosshair !important;
        }
        .map-shell .maplibregl-ctrl,
        .map-shell .maplibregl-ctrl-attrib {
          display: none !important;
        }
        .bx-map-missing-key,
        .bx-map-error {
          position: absolute;
          inset: 0;
          display: grid;
          place-items: center;
          align-content: center;
          gap: 12px;
          background: var(--cream-100, #eff8ff);
          color: var(--ink-900, #12354d);
          font-family: 'Vazirmatn', Tahoma, sans-serif;
          font-weight: 700;
          font-size: 0.85rem;
          z-index: 5;
          text-align: center;
          padding: 20px;
        }
        .bx-map-error p { margin: 0; }
        .bx-map-retry {
          border: none;
          border-radius: 12px;
          padding: 10px 16px;
          background: var(--accent-600, #1677bb);
          color: var(--cream-50, #f8fcff);
          font-family: inherit;
          font-weight: 800;
          font-size: 0.82rem;
          cursor: pointer;
        }
        .bx-map-retry:focus-visible,
        .bx-map-tool:focus-visible {
          outline: 2px solid var(--accent-600, #1677bb);
          outline-offset: 2px;
        }
        .bx-map-tools {
          position: absolute;
          z-index: 6;
          right: 12px;
          bottom: calc(18px + env(safe-area-inset-bottom, 0px));
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          gap: 8px;
        }
        .bx-map-zoom {
          display: flex;
          flex-direction: column;
          overflow: hidden;
          border-radius: 14px;
          box-shadow: 0 8px 22px color-mix(in srgb, var(--ink-900) 16%, transparent);
        }
        .bx-map-zoom .bx-map-tool + .bx-map-tool {
          border-top: 1px solid var(--cream-200, #dff0ff);
        }
        .bx-map-tool {
          width: 44px;
          height: 44px;
          border: none;
          border-radius: 14px;
          background: var(--cream-50, #f8fcff);
          color: var(--accent-600, #1677bb);
          box-shadow: 0 8px 22px color-mix(in srgb, var(--ink-900) 16%, transparent);
          display: grid;
          place-items: center;
          cursor: pointer;
        }
        .bx-map-zoom .bx-map-tool {
          box-shadow: none;
          border-radius: 0;
        }
        .bx-map-locate:disabled { opacity: .6; cursor: wait; }
        .bx-map-locate.is-busy { animation: bxLocatePulse .9s ease-in-out infinite; }
        @keyframes bxLocatePulse { 50% { transform: scale(.94); } }
        .bx-map-locate-hint {
          position: absolute;
          z-index: 6;
          right: 12px;
          bottom: 70px;
          padding: 6px 10px;
          border-radius: 999px;
          background: #12354d;
          color: #f8fcff;
          font-size: 0.72rem;
          font-weight: 700;
          font-family: 'Vazirmatn', Tahoma, sans-serif;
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
          padding: 4px 9px;
          border-radius: 999px;
          background: #12354d;
          color: #f8fcff;
          font-size: 10px;
          font-weight: 700;
          line-height: 1.25;
          white-space: nowrap;
          box-shadow: 0 3px 10px rgba(18, 53, 77, 0.28);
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
          box-shadow: 0 2px 8px color-mix(in srgb, var(--accent-600, #1677bb) 28%, transparent);
          transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms ease;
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
          background: #12354d;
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
