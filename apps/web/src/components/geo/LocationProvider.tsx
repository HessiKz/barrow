'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { MapPinOff } from 'lucide-react';
import { Button, LinkButton } from '@/components/ui/button';
import { useModal } from '@/lib/ui/use-modal';
import { isCourierPath, shouldAskLocation } from '@/lib/geo/location-gate';
import {
  geoSupported,
  requestPosition,
  statusFromError,
  type GeoCoords,
  type GeoStatus,
} from '@/lib/geo/location';
import styles from './LocationProvider.module.css';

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

/**
 * `enabled` gives the screens below access to the position; `required` also asks
 * for it on arrival and blocks the screen without it. Both can change without
 * remounting what is below.
 */
export function LocationProvider({
  children,
  enabled = true,
  required = true,
}: {
  children: React.ReactNode;
  enabled?: boolean;
  required?: boolean;
}) {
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
    if (!required || asked.current) return;
    asked.current = true;
    void request();
  }, [required, request]);

  useEffect(() => {
    if (!enabled || typeof navigator === 'undefined' || !navigator.permissions?.query) return;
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
  }, [enabled, request]);

  const value = useMemo(() => ({ status, coords, request }), [status, coords, request]);

  const blocking = required && (status === 'denied' || status === 'unavailable');

  return (
    <LocationContext.Provider value={enabled ? value : null}>
      {children}
      {blocking ? <LocationBlocked status={status} onRetry={() => void request()} /> : null}
    </LocationContext.Provider>
  );
}

/** Couriers cannot work without GPS, so this covers the page until they allow it. */
function LocationBlocked({ status, onRetry }: { status: GeoStatus; onRetry: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  // Escape cannot dismiss it: there is nothing usable behind.
  useModal(ref, true, () => undefined);
  const unavailable = status === 'unavailable';
  return (
    <div className={styles.overlay}>
      <div
        ref={ref}
        tabIndex={-1}
        className={styles.card}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="geo-title"
        aria-describedby="geo-text"
      >
        <span className={styles.icon} aria-hidden="true">
          <MapPinOff size={28} />
        </span>
        {/* Focus starts on the heading, so no ring sits on a button at load. */}
        <h2 id="geo-title" tabIndex={-1} data-autofocus>{unavailable ? 'موقعیت شما پیدا نشد' : 'دسترسی موقعیت بسته است'}</h2>
        <p id="geo-text">
          {unavailable
            ? 'GPS گوشی را روشن کنید و به فضای باز بروید، بعد دوباره امتحان کنید.'
            : 'فرستنده مسیر شما را زنده می‌بیند. از نشان قفل کنار نشانی صفحه، «موقعیت مکانی» را مجاز کنید.'}
        </p>
        <Button size="lg" block onClick={onRetry}>
          بررسی دوباره
        </Button>
        <LinkButton href="/dashboard" variant="ghost" block>
          رفتن به بخش فرستنده
        </LinkButton>
      </div>
    </div>
  );
}

/** GPS is required for couriers only. Senders pick addresses on the map. */
export function AppLocationGate({ children }: { children: React.ReactNode }) {
  const path = usePathname() || '';
  // One provider for every screen, so moving between them never remounts the page.
  return (
    <LocationProvider enabled={isCourierPath(path)} required={shouldAskLocation(path)}>
      {children}
    </LocationProvider>
  );
}
