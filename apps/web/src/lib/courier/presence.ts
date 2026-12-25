'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation } from '@/components/geo/LocationProvider';
import { ME_QUERY_KEY, useMe } from '@/lib/auth/me';
import { apiFetch, errorMessage, isApiError } from '@/lib/http/api';

/** Online state comes from the server (heartbeat-backed), never from local optimism. */
export function useCourierPresence() {
  const qc = useQueryClient();
  const meQuery = useMe();
  const me = meQuery.data;
  const { request: requestLocation, status: locationStatus } = useLocation();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const online = Boolean(me?.courier?.isOnline);
  const canGoOnline = Boolean(me?.isAdmin || me?.courier?.canAccept);

  const setOnline = async (next: boolean) => {
    if (busy) return;
    setMessage('');
    if (next && !canGoOnline) {
      setMessage('تا تأیید احراز هویت، امکان آنلاین شدن نیست.');
      return;
    }
    setBusy(true);
    try {
      if (next) {
        const coords = await requestLocation();
        if (!coords) {
          setMessage('موقعیت دریافت نشد. دسترسی موقعیت مکانی مرورگر و GPS گوشی را روشن کنید.');
          return;
        }
        await apiFetch('/api/courier/location', {
          json: { orderId: '', lat: coords.lat, lng: coords.lng, heading: null, speed: null, accuracy: null },
        });
      }
      await apiFetch('/api/courier/availability', { method: 'PUT', json: { online: next } });
      await qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
      if (next) void qc.invalidateQueries({ queryKey: ['orders-available'] });
    } catch (e) {
      setMessage(
        isApiError(e) && e.data.error === 'kyc_not_approved'
          ? 'تا تأیید احراز هویت، امکان آنلاین شدن نیست.'
          : errorMessage(e),
      );
    } finally {
      setBusy(false);
    }
  };

  return { online, canGoOnline, busy, message, setOnline, me, meQuery, locationStatus };
}
