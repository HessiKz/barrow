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
}

const NESHAN_KEY = process.env.NEXT_PUBLIC_NESHAN_API_KEY ?? '';

type LeafletNS = typeof import('leaflet');

declare global {
  interface Window {
    L?: LeafletNS;
  }
}

function loadCss(href: string) {
  if (document.querySelector(`link[data-bx-map="${href}"]`)) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = href;
  l.dataset.bxMap = href;
  document.head.appendChild(l);
}

function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    const existing = document.querySelector(`script[data-bx-map="${src}"]`) as HTMLScriptElement | null;
    if (existing) {
      if (window.L) resolve();
      else existing.addEventListener('load', () => resolve());
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.dataset.bxMap = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`failed to load ${src}`));
    document.head.appendChild(s);
  });
}

async function loadLeaflet(): Promise<{ L: LeafletNS; neshan: boolean }> {
  if (NESHAN_KEY) {
    try {
      loadCss('https://static.neshan.org/sdk/leaflet/1.4.0/leaflet.css');
      await loadScript('https://static.neshan.org/sdk/leaflet/1.4.0/leaflet.js');
      if (window.L) return { L: window.L, neshan: true };
    } catch (err) {
      console.warn('Neshan SDK failed, falling back to Carto', err);
    }
  }
  const mod = await import('leaflet');
  return { L: (mod.default ?? mod) as LeafletNS, neshan: false };
}

/** پین HTML با فونت Vazirmatn — بدون متن شکسته داخل SVG */
function pinHtml(kind: 'start' | 'end', label: string) {
  const color = kind === 'start' ? '#16A34A' : '#C8862E';
  return `
    <div class="bx-pin" style="--pin:${color}">
      <div class="bx-pin-bubble">${label}</div>
      <div class="bx-pin-stem">
        <span class="bx-pin-head"></span>
        <span class="bx-pin-point"></span>
      </div>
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
}: MapProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<import('leaflet').Map | null>(null);
  const LRef = useRef<LeafletNS | null>(null);
  const markersLayer = useRef<import('leaflet').LayerGroup | null>(null);
  const routeLayer = useRef<import('leaflet').LayerGroup | null>(null);
  const onClickRef = useRef(onMapClick);
  const onMoveEndRef = useRef(onMoveEnd);
  onClickRef.current = onMapClick;
  onMoveEndRef.current = onMoveEnd;
  const [ready, setReady] = useState(false);
  const skipNextCenter = useRef(false);
  const fitPaddingRef = useRef(fitPaddingBottom);
  fitPaddingRef.current = fitPaddingBottom;

  const invalidate = (map: import('leaflet').Map) => {
    map.invalidateSize({ animate: false });
  };

  useEffect(() => {
    if (!mapRef.current || mapInstance.current) return;
    let cancelled = false;

    (async () => {
      const { L, neshan } = await loadLeaflet();
      if (cancelled || !mapRef.current) return;
      LRef.current = L;

      const interaction = interactive
        ? {}
        : {
            dragging: false,
            touchZoom: false,
            scrollWheelZoom: false,
            doubleClickZoom: false,
            boxZoom: false,
            keyboard: false,
          };

      let map: import('leaflet').Map;
      if (neshan && NESHAN_KEY) {
        map = new (L as unknown as {
          Map: new (el: HTMLElement, opts: Record<string, unknown>) => import('leaflet').Map;
        }).Map(mapRef.current, {
          key: NESHAN_KEY,
          maptype: 'dreamy-gold',
          poi: true,
          traffic: false,
          center: center ?? [35.6892, 51.389],
          zoom,
          attributionControl: false,
          zoomControl: false,
          ...interaction,
        });
      } else {
        map = L.map(mapRef.current, {
          center: center ?? [35.6892, 51.389],
          zoom,
          attributionControl: false,
          zoomControl: false,
          ...interaction,
        });
        L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
          maxZoom: 20,
          subdomains: 'abcd',
        }).addTo(map);
        map.getContainer().classList.add('bx-map-cream');
      }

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

      requestAnimationFrame(() => invalidate(map));
      setTimeout(() => invalidate(map), 120);
      setTimeout(() => invalidate(map), 400);
    })().catch((err) => console.error('map init failed', err));

    return () => {
      cancelled = true;
      mapInstance.current?.remove();
      mapInstance.current = null;
      LRef.current = null;
      markersLayer.current = null;
      routeLayer.current = null;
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
    // شیت بزرگ‌تر می‌شود؛ بدون invalidate نقشه سفید/خالی می‌ماند
    const t1 = setTimeout(() => invalidate(map), 50);
    const t2 = setTimeout(() => invalidate(map), 280);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [picking, fitPaddingBottom]);

  useEffect(() => {
    if (!ready || !mapInstance.current || !markersLayer.current || !LRef.current) return;
    const L = LRef.current;
    markersLayer.current.clearLayers();

    markers?.forEach((m) => {
      if (m.icon === 'courier') {
        const icon = L.divIcon({
          html: `<div class="bx-pin-courier"></div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
          className: 'bx-map-pin',
        });
        markersLayer.current!.addLayer(L.marker([m.lat, m.lng], { icon }));
        return;
      }

      const kind = m.icon === 'start' ? 'start' : 'end';
      const label = m.label || (kind === 'start' ? 'مبدأ' : 'مقصد');
      const icon = L.divIcon({
        html: pinHtml(kind, label),
        iconSize: [72, 64],
        // نوک پین = مختصات واقعی
        iconAnchor: [36, 62],
        className: 'bx-map-pin',
      });
      markersLayer.current!.addLayer(L.marker([m.lat, m.lng], { icon, interactive: false }));
    });
  }, [markers, ready]);

  useEffect(() => {
    if (!ready || !mapInstance.current || !routeLayer.current || !LRef.current) return;
    const L = LRef.current;
    const map = mapInstance.current;
    routeLayer.current.clearLayers();

    if (!polyline || polyline.length === 0) {
      invalidate(map);
      return;
    }

    const routeLine = L.polyline(polyline, {
      color: '#C8862E',
      weight: 5,
      opacity: 0.95,
      lineJoin: 'round',
      className: 'route-line-animated',
    });
    routeLayer.current.addLayer(routeLine);

    const padBottom = Math.min(fitPaddingRef.current, Math.max(160, map.getSize().y * 0.45));

    const fit = () => {
      invalidate(map);
      skipNextCenter.current = true;
      try {
        map.fitBounds(routeLine.getBounds(), {
          paddingTopLeft: [36, 88],
          paddingBottomRight: [36, padBottom],
          maxZoom: 16,
          animate: true,
        });
      } catch {
        /* ignore invalid bounds */
      }
    };

    // بعد از باز شدن شیت سرویس، سایز نقشه را تازه کن بعد fit کن
    requestAnimationFrame(fit);
    setTimeout(fit, 220);

    if (distanceMeters && polyline.length > 1) {
      const midIdx = Math.floor(polyline.length / 2);
      const midPt = polyline[midIdx];
      const km = (distanceMeters / 1000).toFixed(1);
      const mins = Math.max(1, Math.round(distanceMeters / 80));
      const chip = L.marker([midPt[0], midPt[1]], {
        icon: L.divIcon({
          html: `<div class="bx-route-chip">${km} کیلومتر · ${mins} دقیقه</div>`,
          iconSize: [140, 30],
          iconAnchor: [70, 15],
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
        ref={mapRef}
        className={`map-root h-full w-full ${picking ? 'is-picking' : ''} ${className ?? ''}`}
      />
      <style>{`
        .map-root,
        .map-root .leaflet-container {
          height: 100% !important;
          width: 100% !important;
          background: #F5EFD9 !important;
          font-family: 'Vazirmatn', Tahoma, sans-serif !important;
          z-index: 0;
        }
        .map-root.is-picking .leaflet-container { cursor: crosshair !important; }
        .map-root .leaflet-control-zoom,
        .map-root .leaflet-control-attribution { display: none !important; }
        .map-root .bx-map-pin {
          background: transparent !important;
          border: none !important;
        }
        .map-root .bx-map-cream {
          filter: saturate(1.05) contrast(1.02) brightness(1.02);
        }
        .bx-pin {
          width: 72px;
          display: flex;
          flex-direction: column;
          align-items: center;
          font-family: 'Vazirmatn', Tahoma, sans-serif;
          pointer-events: none;
        }
        .bx-pin-bubble {
          margin-bottom: 4px;
          padding: 4px 10px;
          border-radius: 999px;
          background: #1a1a1a;
          color: #FDFCF8;
          font-size: 11px;
          font-weight: 800;
          line-height: 1.2;
          white-space: nowrap;
          box-shadow: 0 4px 12px rgba(0,0,0,.22);
        }
        .bx-pin-stem {
          position: relative;
          width: 28px;
          height: 36px;
          display: flex;
          flex-direction: column;
          align-items: center;
        }
        .bx-pin-head {
          width: 22px;
          height: 22px;
          border-radius: 50% 50% 50% 0;
          transform: rotate(-45deg);
          background: var(--pin, #C8862E);
          border: 3px solid #fff;
          box-shadow: 0 3px 10px rgba(0,0,0,.25);
        }
        .bx-pin-point {
          width: 6px;
          height: 6px;
          margin-top: 2px;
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
        .bx-route-chip {
          background: #2C2418;
          color: #FDFCF8;
          padding: 5px 12px;
          border-radius: 999px;
          font-family: 'Vazirmatn', Tahoma, sans-serif;
          font-size: 0.72rem;
          font-weight: 700;
          white-space: nowrap;
          box-shadow: 0 2px 10px rgba(0,0,0,0.18);
        }
        .route-line-animated {
          stroke-dasharray: 12 10;
          animation: routeDashMove 1.1s linear infinite;
        }
        @keyframes routeDashMove {
          to { stroke-dashoffset: -22; }
        }
        @media (prefers-reduced-motion: reduce) {
          .route-line-animated { animation: none; }
        }
      `}</style>
    </>
  );
}

export default Map;
