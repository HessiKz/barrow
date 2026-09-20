'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { shouldAskLocation } from '@/lib/geo/location-gate';
import {
  geoSupported,
  requestPosition,
  statusFromError,
  type GeoCoords,
  type GeoStatus,
} from '@/lib/geo/location';

type LocationContextValue = {
  status: GeoStatus;
  coords: GeoCoords | null;
  request: () => Promise<GeoCoords | null>;
};

const LocationContext = createContext<LocationContextValue | null>(null);

export function useLocation() {
  const ctx = useContext(LocationContext);
  if (!ctx) {
    throw new Error('useLocation must be used inside LocationProvider');
  }
  return ctx;
}

export function useOptionalLocation() {
  return useContext(LocationContext);
}

export function LocationProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<GeoStatus>('idle');
  const [coords, setCoords] = useState<GeoCoords | null>(null);
  const asked = useRef(false);

  const request = useCallback(async () => {
    if (!geoSupported()) {
      setStatus('unavailable');
      return null;
    }
    setStatus('requesting');
    try {
      const next = await requestPosition();
      setCoords(next);
      setStatus('granted');
      return next;
    } catch (err) {
      setStatus(statusFromError(err));
      return null;
    }
  }, []);

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void request();
  }, [request]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) return;
    let perm: PermissionStatus | undefined;
    void navigator.permissions
      .query({ name: 'geolocation' })
      .then((status) => {
        perm = status;
        status.onchange = () => {
          if (status.state === 'granted') void request();
          if (status.state === 'denied') setStatus('denied');
        };
      })
      .catch(() => undefined);
    return () => {
      if (perm) perm.onchange = null;
    };
  }, [request]);

  const value = useMemo(() => ({ status, coords, request }), [status, coords, request]);

  const blocking = status === 'denied' || status === 'unavailable';

  return (
    <LocationContext.Provider value={value}>
      {children}
      {blocking ? (
        <div className="bx-geo-ov" role="dialog" aria-modal="true" aria-labelledby="bx-geo-title">
          <div className="bx-geo-card">
            <div className="bx-geo-kicker">موقعیت مکانی</div>
            <h2 id="bx-geo-title">موقعیت سفیر لازم است</h2>
            <p>
              {status === 'unavailable'
                ? 'مرورگر شما موقعیت مکانی را پشتیبانی نمی‌کند. برای نمایش زنده موقعیت روی نقشه، موقعیت باید فعال باشد.'
                : 'بدون موقعیت، مشتری و ادمین سفیر را روی نقشه نمی‌بینند. لطفاً دسترسی موقعیت را فعال کنید.'}
            </p>
            <button type="button" className="bx-geo-cta" onClick={() => void request()}>
              درخواست دوباره دسترسی
            </button>
          </div>
          <style>{geoCss}</style>
        </div>
      ) : null}
    </LocationContext.Provider>
  );
}

/** GPS is required for couriers only. Senders pick addresses on the map. */
export function AppLocationGate({ children }: { children: React.ReactNode }) {
  const path = usePathname() || '';
  if (!shouldAskLocation(path)) return children;
  return <LocationProvider>{children}</LocationProvider>;
}

const geoCss = `
  .bx-geo-ov {
    position: fixed; inset: 0; z-index: 120;
    background: color-mix(in srgb, #12354d 48%, transparent);
    backdrop-filter: blur(8px);
    display: grid; place-items: center; padding: 20px;
  }
  .bx-geo-card {
    width: min(380px, 100%);
    background: var(--cream-50);
    border-radius: 22px;
    padding: 22px 18px 18px;
    border: 1px solid var(--cream-200);
    text-align: center;
    font-family: Vazirmatn, sans-serif;
  }
  .bx-geo-kicker { font-size: .68rem; font-weight: 800; color: var(--accent-600); letter-spacing: .04em; }
  .bx-geo-card h2 { margin: 8px 0 10px; font-size: 1.12rem; color: var(--ink-900); }
  .bx-geo-card p { margin: 0 0 16px; font-size: .82rem; line-height: 1.7; color: var(--ink-500); }
  .bx-geo-cta {
    width: 100%; border: none; border-radius: 14px; padding: 12px;
    background: var(--accent-600); color: var(--cream-50);
    font-family: inherit; font-weight: 800; font-size: .88rem; cursor: pointer;
  }
`;
