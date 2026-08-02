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
  /** Keep map interactive while parent shows a center pin overlay */
  picking?: boolean;
  /** Extra bottom padding so route fits above the sheet */
  fitPaddingBottom?: number;
  /** Decorative / backdrop maps (no drag, zoom, or click) */
  interactive?: boolean;
}

const NESHAN_KEY = process.env.NEXT_PUBLIC_NESHAN_API_KEY ?? '';

type LeafletNS = typeof import('leaflet');

declare global {
  interface Window {
    L?: LeafletNS;
  }
}

function teardropSvg(fill: string, letter: string) {
  return encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="52" viewBox="0 0 40 52">
      <defs>
        <filter id="s" x="-30%" y="-20%" width="160%" height="150%">
          <feDropShadow dx="0" dy="2" stdDeviation="2.2" flood-opacity="0.32"/>
        </filter>
      </defs>
      <path filter="url(#s)" fill="${fill}" d="M20 1C9.5 1 1 9.5 1 20c0 14.2 19 31 19 31s19-16.8 19-31C39 9.5 30.5 1 20 1z"/>
      <circle cx="20" cy="19" r="8.2" fill="#fff"/>
      <text x="20" y="23.2" text-anchor="middle" font-size="11" font-weight="700" font-family="Tahoma,sans-serif" fill="${fill}">${letter}</text>
    </svg>`,
  );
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

      requestAnimationFrame(() => map.invalidateSize());
      setTimeout(() => map.invalidateSize(), 200);
      setTimeout(() => map.invalidateSize(), 500);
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
    // Ensure clicks reach the map while picking (overlays must not steal them)
    map.getContainer().style.cursor = picking ? 'crosshair' : '';
    setTimeout(() => map.invalidateSize(), 80);
  }, [picking]);

  useEffect(() => {
    if (!ready || !mapInstance.current || !markersLayer.current || !LRef.current) return;
    const L = LRef.current;
    markersLayer.current.clearLayers();

    markers?.forEach((m) => {
      if (m.icon === 'courier') {
        const icon = L.divIcon({
          html: `<div style="width:26px;height:26px;border-radius:50%;background:#1a1a1a;border:3px solid #fff;box-shadow:0 2px 10px rgba(0,0,0,.28)"></div>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
          className: 'bx-map-pin',
        });
        markersLayer.current!.addLayer(L.marker([m.lat, m.lng], { icon }));
        return;
      }

      const fill = m.icon === 'start' ? '#16A34A' : '#C8862E';
      const letter = m.icon === 'start' ? 'م' : 'مق';
      const icon = L.divIcon({
        html: `<img src="data:image/svg+xml,${teardropSvg(fill, letter)}" width="40" height="52" alt="" draggable="false" />`,
        iconSize: [40, 52],
        iconAnchor: [20, 50],
        className: 'bx-map-pin',
      });
      markersLayer.current!.addLayer(L.marker([m.lat, m.lng], { icon, interactive: false }));
    });
  }, [markers, ready]);

  useEffect(() => {
    if (!ready || !mapInstance.current || !routeLayer.current || !LRef.current) return;
    const L = LRef.current;
    routeLayer.current.clearLayers();

    if (polyline && polyline.length > 0) {
      const routeLine = L.polyline(polyline, {
        color: '#C8862E',
        weight: 5,
        opacity: 0.95,
        lineJoin: 'round',
        className: 'route-line-animated',
      });
      routeLayer.current.addLayer(routeLine);
      skipNextCenter.current = true;
      mapInstance.current.fitBounds(routeLine.getBounds(), {
        paddingTopLeft: [40, 80],
        paddingBottomRight: [40, fitPaddingBottom],
        maxZoom: 16,
      });

      if (distanceMeters) {
        const midIdx = Math.floor(polyline.length / 2);
        const midPt = polyline[midIdx];
        const km = (distanceMeters / 1000).toFixed(1);
        const mins = Math.max(1, Math.round(distanceMeters / 80));
        const chip = L.marker([midPt[0], midPt[1]], {
          icon: L.divIcon({
            html: `<div style="background:#2C2418;color:#FDFCF8;padding:5px 12px;border-radius:999px;font-family:Vazirmatn,sans-serif;font-size:0.72rem;font-weight:700;white-space:nowrap;box-shadow:0 2px 10px rgba(0,0,0,0.18)">${km} ک.م · ${mins} دقیقه</div>`,
            iconSize: [120, 28],
            iconAnchor: [60, 14],
            className: '',
          }),
          interactive: false,
        });
        routeLayer.current.addLayer(chip);
      }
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
          font-family: 'Vazirmatn', sans-serif !important;
          z-index: 0;
        }
        .map-root.is-picking .leaflet-container {
          cursor: crosshair !important;
        }
        .map-root .leaflet-control-zoom,
        .map-root .leaflet-control-attribution { display: none !important; }
        .map-root .bx-map-pin {
          background: transparent !important;
          border: none !important;
        }
        .map-root .bx-map-cream {
          filter: saturate(1.05) contrast(1.02) brightness(1.02);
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
