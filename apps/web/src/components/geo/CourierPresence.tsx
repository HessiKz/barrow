'use client';

import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation } from '@/components/geo/LocationProvider';
import { findCourierActiveOrder } from '@/lib/courier/active-order';
import { useMe } from '@/lib/auth/me';

/** Server treats a courier as online only while pings arrive within its 2-minute presence window. */
const HEARTBEAT_MS = 30_000;

type Fix = {
  lat: number;
  lng: number;
  heading: number | null;
  speed: number | null;
  accuracy: number;
};

export function CourierPresence() {
  const { request } = useLocation();
  const asked = useRef(false);
  const lastFix = useRef<Fix | null>(null);
  const { data: me } = useMe();
  const { data: courierOrders } = useQuery({
    queryKey: ['courier-orders'],
    queryFn: async () => (await fetch('/api/courier/orders')).json(),
    refetchInterval: 15_000,
  });
  const activeOrder = findCourierActiveOrder(courierOrders);
  const orderId = activeOrder?.id || '';
  const online = Boolean(me?.courier?.isOnline);

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void request();
  }, [request]);

  useEffect(() => {
    if (!navigator.geolocation) return;
    const send = (fix: Fix) =>
      fetch('/api/courier/location', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, ...fix }),
      }).catch(() => undefined);

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        const fix: Fix = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          heading: typeof position.coords.heading === 'number' ? position.coords.heading : null,
          speed: typeof position.coords.speed === 'number' ? position.coords.speed : null,
          accuracy: position.coords.accuracy,
        };
        lastFix.current = fix;
        void send(fix);
      },
      () => undefined,
      { enableHighAccuracy: true, maximumAge: 8_000, timeout: 15_000 },
    );

    // watchPosition goes quiet when the courier stands still; keep presence alive anyway.
    const heartbeat = window.setInterval(() => {
      if (!online && !orderId) return;
      if (document.visibilityState !== 'visible') return;
      if (lastFix.current) void send(lastFix.current);
    }, HEARTBEAT_MS);

    return () => {
      navigator.geolocation.clearWatch(watchId);
      window.clearInterval(heartbeat);
    };
  }, [orderId, online]);

  return null;
}
