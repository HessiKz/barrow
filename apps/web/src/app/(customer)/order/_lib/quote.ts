'use client';

import { quotePriceFromRule, type PricingQuoteRule } from '@barrow/types';
import { queryOptions } from '@tanstack/react-query';
import { apiFetch, ApiError, errorMessage, isApiError } from '@/lib/http/api';
import type { Tier } from '@/lib/store/order-draft';

export type Point = { lat: number; lng: number };

export type Route = {
  coords: [number, number][];
  distanceMeters: number;
  durationSec?: number;
};

export type Pricing = PricingQuoteRule & {
  /** 0 = no limit. */
  maxDistanceKm?: number;
};

/** Same box the map API accepts. */
export const inServiceArea = (p: Point) => p.lat >= 25 && p.lat <= 39.8 && p.lng >= 44 && p.lng <= 63.4;

export function routeQuery(origin: Point | undefined, destination: Point | undefined) {
  return queryOptions({
    queryKey: ['route', origin?.lat, origin?.lng, destination?.lat, destination?.lng],
    enabled: Boolean(origin && destination),
    staleTime: 5 * 60_000,
    queryFn: async ({ signal }): Promise<Route> => {
      const data = await apiFetch<Route>(
        `/api/maps/direction?originLat=${origin!.lat}&originLng=${origin!.lng}&destLat=${destination!.lat}&destLng=${destination!.lng}`,
        { signal },
      );
      if (!data.coords?.length) throw new ApiError('مسیری بین این دو نقطه پیدا نشد.', 404);
      return data;
    },
  });
}

export function routeErrorText(error: unknown): string {
  if (isApiError(error) && error.status === 400) return 'این مسیر خارج از محدودهٔ خدمت است. مبدأ یا مقصد را تغییر دهید.';
  if (isApiError(error) && error.status === 502) return 'مسیر محاسبه نشد. دوباره تلاش کنید.';
  return errorMessage(error);
}

export function pricingQuery(tier: Tier | undefined) {
  return queryOptions({
    queryKey: ['pricing', tier],
    enabled: Boolean(tier),
    staleTime: 60_000,
    queryFn: ({ signal }) => apiFetch<Pricing>(`/api/orders/pricing?tier=${tier}`, { signal }),
  });
}

/** The server's own formula; null until both inputs are known. */
export function priceFor(pricing: Pricing | undefined, route: Route | undefined, weightKg: number): number | null {
  if (!pricing || !route) return null;
  return quotePriceFromRule(pricing, route.distanceMeters, weightKg);
}

export function overLimitKm(pricing: Pricing | undefined, route: Route | undefined): number | null {
  const max = pricing?.maxDistanceKm ?? 0;
  return max > 0 && route && route.distanceMeters > max * 1000 ? max : null;
}

export function formatKm(meters: number) {
  return `${Number((meters / 1000).toFixed(1)).toLocaleString('fa-IR')} کیلومتر`;
}
