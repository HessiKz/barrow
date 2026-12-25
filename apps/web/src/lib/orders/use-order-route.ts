'use client';

import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/http/api';
import type { OrderView } from '@/lib/orders/types';

type RouteInfo = { coords?: [number, number][]; distanceMeters?: number; durationSec?: number };

/** The road from pickup to drop-off. `polyline` stays empty when no route could be found. */
export function useOrderRoute(id: string, order: OrderView | undefined, enabled: boolean) {
  const query = useQuery({
    queryKey: ['route', id, order?.originLat, order?.originLng, order?.destLat, order?.destLng],
    enabled: Boolean(order) && enabled,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: () => {
      const q = new URLSearchParams({
        originLat: String(order?.originLat),
        originLng: String(order?.originLng),
        destLat: String(order?.destLat),
        destLng: String(order?.destLng),
      });
      return apiFetch<RouteInfo>(`/api/maps/direction?${q.toString()}`);
    },
  });

  const coords = query.data?.coords;
  const polyline = useMemo((): [number, number][] => (coords && coords.length >= 2 ? coords : []), [coords]);
  return { polyline, distanceMeters: query.data?.distanceMeters, durationSec: query.data?.durationSec };
}
