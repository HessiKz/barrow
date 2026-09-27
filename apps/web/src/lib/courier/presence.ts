'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation } from '@/components/geo/LocationProvider';
import { ME_QUERY_KEY, useMe } from '@/lib/auth/me';

/** Online state comes from the server (heartbeat-backed), never from local optimism. */
export function useCourierPresence() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const { request: requestLocation } = useLocation();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const online = Boolean(me?.courier?.isOnline);
  const canGoOnline = Boolean(me?.isAdmin || me?.courier?.canAccept);

  const setOnline = async (next: boolean) => {
    if (busy) return;
    setMessage('');
    if (next && !canGoOnline) {
      setMessage('تا تأیید احراز هویت، امکان آنلاین شدن نیست');
      return;
    }
    setBusy(true);
    try {
      if (next) {
        const coords = await requestLocation();
        if (!coords) {
          setMessage('برای آنلاین شدن، دسترسی موقعیت مکانی را فعال کن');
          return;
        }
        await fetch('/api/courier/location', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId: '', lat: coords.lat, lng: coords.lng, heading: null, speed: null, accuracy: 0 }),
        });
      }
      const res = await fetch('/api/courier/availability', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ online: next }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setMessage(
          body.error === 'kyc_not_approved'
            ? 'تا تأیید احراز هویت، امکان آنلاین شدن نیست'
            : 'تغییر وضعیت ناموفق بود؛ دوباره تلاش کن',
        );
        return;
      }
      await qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
      if (next) void qc.invalidateQueries({ queryKey: ['orders-available'] });
    } catch {
      setMessage('ارتباط با سرور برقرار نشد');
    } finally {
      setBusy(false);
    }
  };

  return { online, canGoOnline, busy, message, setOnline, me };
}
