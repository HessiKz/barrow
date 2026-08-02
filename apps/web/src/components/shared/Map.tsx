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
}: MapProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<L.Map | null>(null);
  const markersLayer = useRef<L.LayerGroup | null>(null);
  const routeLayer = useRef<L.LayerGroup | null>(null);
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
      const leaflet = (await import('leaflet')).default;
      if (cancelled || !mapRef.current) return;

      const map = leaflet.map(mapRef.current, {
        center: center ?? [35.6892, 51.3890],
        zoom,
        attributionControl: false,
        zoomControl: false,
      });

      leaflet.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', { maxZoom: 19 }).addTo(map);

      map.on('click', (e: L.LeafletMouseEvent) => onClickRef.current?.(e.latlng.lat, e.latlng.lng));
      map.on('moveend', () => {
        const c = map.getCenter();
        onMoveEndRef.current?.(c.lat, c.lng);
      });

      mapInstance.current = map;
      markersLayer.current = leaflet.layerGroup().addTo(map);
      routeLayer.current = leaflet.layerGroup().addTo(map);
      setReady(true);
      // initial center report for pickers
      const c = map.getCenter();
      onMoveEndRef.current?.(c.lat, c.lng);
    })();

    return () => {
      cancelled = true;
      mapInstance.current?.remove();
      mapInstance.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapInstance.current || !center) return;
    if (skipNextCenter.current) {
      skipNextCenter.current = false;
      return;
    }
    // Don't fight the user while dragging during pick mode
    if (picking && mapInstance.current.getBounds().contains(center)) {
      const cur = mapInstance.current.getCenter();
      const dLat = Math.abs(cur.lat - center[0]);
      const dLng = Math.abs(cur.lng - center[1]);
      if (dLat < 0.00015 && dLng < 0.00015) return;
    }
    mapInstance.current.setView(center, zoom, { animate: true });
  }, [center, zoom, picking]);

  useEffect(() => {
    if (!ready || !mapInstance.current || !markersLayer.current) return;
    markersLayer.current.clearLayers();
    (async () => {
      const Lmod = (await import('leaflet')).default;
      markers?.forEach((m) => {
        const isCourier = m.icon === 'courier';
        const color = isCourier ? '#C8862E' : m.icon === 'start' ? '#C8862E' : '#E8B265';
        const size = isCourier ? 20 : 16;
        const html = `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${color};border:3px solid #FDFCF8;box-shadow:0 2px 8px rgba(44,36,24,0.25)"></div>`;
        const icon = Lmod.divIcon({
          html,
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
          className: '',
        });
        markersLayer.current!.addLayer(Lmod.marker([m.lat, m.lng], { icon }));
      });
    })();
  }, [markers, ready]);

  useEffect(() => {
    if (!ready || !mapInstance.current || !routeLayer.current) return;
    routeLayer.current.clearLayers();
    (async () => {
      const Lmod = (await import('leaflet')).default;
      if (polyline && polyline.length > 0) {
        const routeLine = Lmod.polyline(polyline, {
          color: '#C8862E',
          weight: 4,
          opacity: 0.95,
          className: 'route-line-animated',
        });
        routeLayer.current!.addLayer(routeLine);
        skipNextCenter.current = true;
        mapInstance.current!.fitBounds(routeLine.getBounds(), {
          paddingTopLeft: [40, 80],
          paddingBottomRight: [40, fitPaddingBottom],
          maxZoom: 16,
        });

        if (distanceMeters) {
          const midIdx = Math.floor(polyline.length / 2);
          const midPt = polyline[midIdx];
          const km = (distanceMeters / 1000).toFixed(1);
          const mins = Math.max(1, Math.round(distanceMeters / 80));
          const chip = Lmod.marker([midPt[0], midPt[1]], {
            icon: Lmod.divIcon({
              html: `<div style="background:#2C2418;color:#FDFCF8;padding:5px 12px;border-radius:999px;font-family:Vazirmatn,sans-serif;font-size:0.72rem;font-weight:700;white-space:nowrap;box-shadow:0 2px 10px rgba(0,0,0,0.18)">${km} ک.م · ${mins} دقیقه</div>`,
              iconSize: [120, 28],
              iconAnchor: [60, 14],
              className: '',
            }),
          });
          routeLayer.current!.addLayer(chip);
        }
      }
    })();
  }, [polyline, ready, distanceMeters, fitPaddingBottom]);

  return (
    <>
      <div ref={mapRef} className={`map-root h-full w-full ${className ?? ''}`} />
      <style>{`
        .map-root .leaflet-container {
          background: #FAF6EC !important;
          font-family: 'Vazirmatn', sans-serif !important;
        }
        .map-root .leaflet-control-zoom,
        .map-root .leaflet-control-attribution { display: none !important; }
        .route-line-animated {
          stroke-dasharray: 10 10;
          animation: routeDashMove 1.1s linear infinite;
        }
        @keyframes routeDashMove {
          to { stroke-dashoffset: -20; }
        }
        @media (prefers-reduced-motion: reduce) {
          .route-line-animated { animation: none; }
        }
      `}</style>
    </>
  );
}

export default Map;
