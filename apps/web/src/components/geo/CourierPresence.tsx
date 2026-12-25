'use client';

import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { COURIER_ORDERS_KEY, useCourierOrders } from '@/lib/courier/orders';
import { shouldSendFix, type SentFix } from '@/lib/courier/heartbeat';
import { publishPosition } from '@/lib/courier/position';
import { ME_QUERY_KEY, useMe } from '@/lib/auth/me';
import { apiFetch, isApiError } from '@/lib/http/api';

type Fix = {
  lat: number;
  lng: number;
  heading: number | null;
  speed: number | null;
  accuracy: number;
};

/**
 * Reports the courier's position while online or on a trip, and nothing
 * otherwise. GPS updates are throttled by time and distance (lib/courier/heartbeat).
 */
export function CourierPresence() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const isCourier = Boolean(me?.courier);
  const { active } = useCourierOrders({ enabled: isCourier });
  const orderId = active?.id ?? '';
  const online = Boolean(me?.courier?.isOnline);

  useEffect(() => {
    if ((!online && !orderId) || !navigator.geolocation) return;
    let latest: Fix | null = null;
    let sent: SentFix | null = null;
    let sending = false;
    let pausedUntil = 0;

    const flush = async () => {
      const now = Date.now();
      if (!latest || sending || now < pausedUntil) return;
      // Off screen, only a trip is worth reporting.
      if (!orderId && document.visibilityState !== 'visible') return;
      if (!shouldSendFix(sent, latest, now, Boolean(orderId))) return;
      const fix = latest;
      sending = true;
      try {
        await apiFetch('/api/courier/location', { json: { orderId, ...fix } });
        sent = { lat: fix.lat, lng: fix.lng, at: now };
      } catch (e) {
        if (isApiError(e) && (e.status === 401 || e.status === 403)) {
          pausedUntil = now + 5 * 60_000;
          void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
        } else if (isApiError(e) && (e.status === 404 || e.status === 409)) {
          // The order finished or was taken away: refresh and stop naming it.
          pausedUntil = now + 30_000;
          void qc.invalidateQueries({ queryKey: COURIER_ORDERS_KEY });
        } else {
          pausedUntil = now + 15_000;
        }
      } finally {
        sending = false;
      }
    };

    const watchId = navigator.geolocation.watchPosition(
      ({ coords }) => {
        latest = {
          lat: coords.latitude,
          lng: coords.longitude,
          heading: Number.isFinite(coords.heading) ? coords.heading : null,
          speed: Number.isFinite(coords.speed) ? coords.speed : null,
          accuracy: coords.accuracy,
        };
        publishPosition(latest);
        void flush();
      },
      () => undefined,
      { enableHighAccuracy: true, maximumAge: 8_000, timeout: 30_000 },
    );
    // watchPosition goes quiet when standing still; this keeps presence alive.
    const timer = window.setInterval(() => void flush(), 10_000);

    return () => {
      navigator.geolocation.clearWatch(watchId);
      window.clearInterval(timer);
    };
  }, [orderId, online, qc]);

  return null;
}
