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
}

type LeafletNS = typeof import('leaflet');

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
}: MapProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<import('leaflet').Map | null>(null);
  const LRef = useRef<LeafletNS | null>(null);
  const markersLayer = useRef<import('leaflet').LayerGroup | null>(null);
  const routeLayer = useRef<import('leaflet').LayerGroup | null>(null);
  const tileLayerRef = useRef<import('leaflet').TileLayer | null>(null);
  const onClickRef = useRef(onMapClick);
  const onMoveEndRef = useRef(onMoveEnd);
  onClickRef.current = onMapClick;
  onMoveEndRef.current = onMoveEnd;
  const markersRef = useRef(markers);
  markersRef.current = markers;
  const [ready, setReady] = useState(false);
  const skipNextCenter = useRef(false);
  const fitPaddingRef = useRef(fitPaddingBottom);
  fitPaddingRef.current = fitPaddingBottom;

  const refreshTiles = (map: import('leaflet').Map) => {
    map.invalidateSize({ animate: false });
    tileLayerRef.current?.redraw();
  };

  useEffect(() => {
    const onStageSettled = () => {
      const map = mapInstance.current;
      if (!map) return;
      refreshTiles(map);
      setTimeout(() => refreshTiles(map), 80);
      setTimeout(() => refreshTiles(map), 280);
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
        fadeAnimation: true,
        zoomAnimation: interactive,
      });

      // تایل از دامنهٔ خودمان (پروکسی) — CDNهای خارجی در کلاینت ایران اغلب لود نمی‌شوند
      const tiles = L.tileLayer('/api/maps/tiles/{z}/{x}/{y}', {
        maxZoom: 20,
        tileSize: 256,
        zoomOffset: 0,
        updateWhenIdle: false,
        updateWhenZooming: true,
        keepBuffer: 6,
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
      setReady(true);

      if (interactive) {
        const c = map.getCenter();
        onMoveEndRef.current?.(c.lat, c.lng);
      }

      requestAnimationFrame(() => refreshTiles(map));
      setTimeout(() => refreshTiles(map), 150);
      setTimeout(() => refreshTiles(map), 450);
    })().catch((err) => console.error('map init failed', err));

    return () => {
      cancelled = true;
      mapInstance.current?.remove();
      mapInstance.current = null;
      LRef.current = null;
      markersLayer.current = null;
      routeLayer.current = null;
      tileLayerRef.current = null;
      setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!mapInstance.current || !center) return;
    if (skipNextCenter.current) {
      skipNextCenter.current = false;
      return;
    }
    if (picking && mapInstance.current.getBounds().contains(center)) {
      const cur = mapInstance.current.getCenter();
      const dLat = Math.abs(cur.lat - center[0]);
      const dLng = Math.abs(cur.lng - center[1]);
      if (dLat < 0.00015 && dLng < 0.00015) return;
    }
    mapInstance.current.setView(center, zoom, { animate: true });
  }, [center, zoom, picking]);

  useEffect(() => {
    const map = mapInstance.current;
    if (!map) return;
    map.getContainer().style.cursor = picking ? 'crosshair' : '';
    // After origin/dest confirm, sheet grows and fitBounds runs — tiles need
    // several redraws once the GSAP stage compositing layer is gone.
    const timers = [0, 60, 200, 400, 700].map((ms) =>
      setTimeout(() => refreshTiles(map), ms),
    );
    return () => {
      timers.forEach(clearTimeout);
    };
  }, [picking, fitPaddingBottom]);

  useEffect(() => {
    if (!ready || !mapInstance.current || !markersLayer.current || !LRef.current) return;
    const L = LRef.current;
    const map = mapInstance.current;
    markersLayer.current.clearLayers();

    const points: [number, number][] = [];

    markers?.forEach((m) => {
      points.push([m.lat, m.lng]);

      if (m.icon === 'courier') {
        const icon = L.divIcon({
          html: courierHtml(m.label || 'سفیر'),
          iconSize: [72, 72],
          iconAnchor: [36, 36],
          className: 'bx-map-pin',
        });
        markersLayer.current!.addLayer(
          L.marker([m.lat, m.lng], { icon, zIndexOffset: 900 }),
        );
        return;
      }

      const kind = m.icon === 'start' ? 'start' : 'end';
      const label = m.label || (kind === 'start' ? 'مبدأ' : 'مقصد');
      const icon = L.divIcon({
        html: pinHtml(kind, label),
        iconSize: [78, 66],
        iconAnchor: [39, 64],
        className: 'bx-map-pin',
      });
      markersLayer.current!.addLayer(L.marker([m.lat, m.lng], { icon, interactive: false }));
    });

    const courier = markers?.find((m) => m.icon === 'courier');
    if (followCourier && courier) {
      skipNextCenter.current = true;
      map.panTo([courier.lat, courier.lng], { animate: true, duration: 0.55 });
      return;
    }

    // First time courier appears (or no polyline yet): fit all markers into view.
    if (courier && points.length >= 2 && (!polyline || polyline.length < 2)) {
      try {
        skipNextCenter.current = true;
        map.fitBounds(L.latLngBounds(points).pad(0.18), {
          paddingTopLeft: [28, 96],
          paddingBottomRight: [28, Math.min(fitPaddingRef.current, 320)],
          maxZoom: 15,
          animate: false,
        });
      } catch {
        /* ignore */
      }
    }
  }, [markers, ready, followCourier, polyline]);

  useEffect(() => {
    if (!ready || !mapInstance.current || !routeLayer.current || !LRef.current) return;
    const L = LRef.current;
    const map = mapInstance.current;
    routeLayer.current.clearLayers();

    if (!polyline || polyline.length < 2) {
      refreshTiles(map);
      return;
    }

    // خط مسیر دو لایه مثل اسنپ (سایه + رنگ اصلی)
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

    const sizeY = map.getSize().y || 600;
    const padBottom = Math.min(fitPaddingRef.current, Math.max(180, Math.round(sizeY * 0.42)));

    const courier = markersRef.current?.find((m) => m.icon === 'courier');
    const fitPoints: [number, number][] = [...polyline];
    if (courier) fitPoints.push([courier.lat, courier.lng]);

    const fit = () => {
      refreshTiles(map);
      skipNextCenter.current = true;
      try {
        map.fitBounds(L.latLngBounds(fitPoints).pad(0.08), {
          paddingTopLeft: [28, 96],
          paddingBottomRight: [28, padBottom],
          maxZoom: 15,
          animate: false,
        });
      } catch {
        /* ignore */
      }
      // بعد از جابه‌جایی ویو، تایل‌ها را دوباره بکش
      setTimeout(() => refreshTiles(map), 40);
      setTimeout(() => refreshTiles(map), 200);
    };

    requestAnimationFrame(fit);
    setTimeout(fit, 120);
    setTimeout(fit, 360);

    if (distanceMeters) {
      const midIdx = Math.floor(polyline.length / 2);
      const midPt = polyline[midIdx];
      const km = (distanceMeters / 1000).toFixed(1);
      const mins = Math.max(1, Math.round(distanceMeters / 80));
      const chip = L.marker([midPt[0], midPt[1]], {
        icon: L.divIcon({
          html: `<div class="bx-route-chip">${km} کیلومتر · ${mins} دقیقه</div>`,
          iconSize: [150, 32],
          iconAnchor: [75, 16],
          className: 'bx-map-pin',
        }),
        interactive: false,
      });
      routeLayer.current.addLayer(chip);
    }
  }, [polyline, ready, distanceMeters, fitPaddingBottom]);

  return (
    <>
      <div
        className={`map-shell h-full w-full ${picking ? 'is-picking' : ''} ${!interactive ? 'is-locked' : ''} ${className ?? ''}`}
        style={{ height: '100%', width: '100%' }}
      >
        {/*
          Leaflet mutates this node's classList (adds leaflet-container, etc.).
          Never bind React className here — re-renders (e.g. picking flip) would
          wipe those classes and Tailwind img{max-width:100%} collapses tiles to 0 width.
        */}
        <div ref={mapRef} className="map-root" />
      </div>
      <style>{`
        .map-shell,
        .map-shell .map-root,
        .map-shell .leaflet-container {
          height: 100% !important;
          width: 100% !important;
          background: #E8F0E2 !important;
          font-family: 'Vazirmatn', Tahoma, sans-serif !important;
          z-index: 0;
        }
        .map-shell img.leaflet-tile {
          /* Tailwind preflight sets img{max-width:100%} which zeros tile width
             inside Leaflet's 0-sized tile-container ancestors. */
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
          width: 78px;
          display: flex;
          flex-direction: column;
          align-items: center;
          font-family: 'Vazirmatn', Tahoma, sans-serif;
          pointer-events: none;
        }
        .bx-pin-bubble {
          margin-bottom: 5px;
          padding: 5px 11px;
          border-radius: 999px;
          background: #1C1915;
          color: #f8fcff;
          font-size: 11px;
          font-weight: 800;
          letter-spacing: -0.01em;
          line-height: 1.2;
          white-space: nowrap;
          box-shadow: 0 4px 14px rgba(0,0,0,.2);
        }
        .bx-pin-glyph {
          position: relative;
          width: 26px;
          height: 34px;
          display: flex;
          justify-content: center;
        }
        .bx-pin-head {
          width: 22px;
          height: 22px;
          border-radius: 50% 50% 50% 0;
          transform: rotate(-45deg);
          background: var(--pin, #1677bb);
          border: 3px solid #fff;
          box-shadow: 0 3px 10px rgba(0,0,0,.22);
        }
        .bx-pin-shadow {
          position: absolute;
          bottom: 0;
          width: 8px;
          height: 4px;
          border-radius: 50%;
          background: rgba(0,0,0,.22);
          filter: blur(1px);
        }
        .bx-pin-courier {
          width: 26px;
          height: 26px;
          border-radius: 50%;
          background: #1a1a1a;
          border: 3px solid #fff;
          box-shadow: 0 2px 10px rgba(0,0,0,.28);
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
