'use client';

import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation } from '@/components/geo/LocationProvider';
import { findCourierActiveOrder } from '@/lib/courier/active-order';

export function CourierPresence() {
  const { request } = useLocation();
  const asked = useRef(false);
  const { data: courierOrders } = useQuery({
    queryKey: ['courier-orders'],
    queryFn: async () => (await fetch('/api/courier/orders')).json(),
    refetchInterval: 15_000,
  });
  const activeOrder = findCourierActiveOrder(courierOrders);

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void request();
  }, [request]);

  useEffect(() => {
    if (!navigator.geolocation) return;
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        void fetch('/api/courier/location', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderId: activeOrder?.id || '',
            lat: position.coords.latitude,
            lng: position.coords.longitude,
            heading: typeof position.coords.heading === 'number' ? position.coords.heading : null,
            speed: typeof position.coords.speed === 'number' ? position.coords.speed : null,
            accuracy: position.coords.accuracy,
          }),
        });
      },
      () => undefined,
      { enableHighAccuracy: true, maximumAge: 8_000, timeout: 15_000 },
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [activeOrder?.id]);

  return null;
}
