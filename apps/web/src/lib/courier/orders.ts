import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch, isApiError } from '@/lib/http/api';
import { acceptErrorFa, findCourierActiveOrder, isCourierActiveStatus } from '@/lib/courier/active-order';

/** Newest first. The API lists running orders before finished ones, so a page that mixes them sorts by date. */
export function byNewest<T extends { createdAt: string }>(orders: T[]): T[] {
  return orders.slice().sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export type CourierOrder = {
  id: string;
  orderNumber?: string;
  courierId?: string;
  tier: string;
  status: string;
  originAddress: string;
  originLat: number;
  originLng: number;
  destinationAddress: string;
  destLat: number;
  destLng: number;
  walkingDistanceM?: number;
  parcelDescription?: string;
  declaredWeightKg: number;
  quotedPrice?: number;
  finalPrice?: number;
  amountDue?: number;
  paidAmount?: number;
  cashCollected?: number;
  commissionAmount?: number;
  courierPayout?: number;
  paymentMethod?: string;
  paymentStatus?: string;
  paidBy?: string;
  cancellationReason?: string;
  createdAt: string;
  deliveredAt?: string;
  /** Radar only: distance from the search center to pickup. */
  pickupDistanceM?: number | null;
  /** Radar only: distance from drop-off to the courier's preferred destination. */
  destMatchM?: number | null;
  recipientName?: string;
  recipientPhone?: string;
  sender?: { name?: string; phone?: string; photo?: string };
  recipient?: { name?: string; phone?: string; photo?: string };
  dispute?: {
    originalWeightKg: number;
    flaggedWeightKg: number;
    originalPrice: number;
    revisedPrice: number;
    customerDecision: 'pending' | 'accepted' | 'rejected' | string;
  } | null;
};

export function asOrderList(data: unknown): CourierOrder[] {
  return Array.isArray(data) ? (data as CourierOrder[]) : [];
}

export function fareOf(order: { quotedPrice?: number; finalPrice?: number }): number | null {
  return order.finalPrice || order.quotedPrice || null;
}

export const COURIER_ORDERS_KEY = ['courier-orders'] as const;

/** The courier's own orders. Every screen shares this one request. */
export function useCourierOrders({ enabled = true }: { enabled?: boolean } = {}) {
  const query = useQuery({
    queryKey: COURIER_ORDERS_KEY,
    queryFn: async () => asOrderList(await apiFetch('/api/courier/orders')),
    enabled,
    staleTime: 5_000,
    // Fast while on a trip (cancellations, dispute answers), slow otherwise.
    refetchInterval: (q) => (findCourierActiveOrder(q.state.data) ? 15_000 : 60_000),
  });
  const active = (findCourierActiveOrder(query.data) as CourierOrder | null) ?? null;
  return { ...query, active };
}

/** One order, refreshed only while it can still change. */
export function useCourierOrder(id: string, liveMs = 10_000) {
  return useQuery({
    queryKey: ['order', id],
    queryFn: () => apiFetch<CourierOrder>(`/api/orders/${encodeURIComponent(id)}`),
    refetchInterval: (q) => {
      const status = q.state.data?.status;
      return status && (status === 'placed' || isCourierActiveStatus(status)) ? liveMs : false;
    },
  });
}

export async function acceptOrder(id: string): Promise<{ id: string }> {
  try {
    await apiFetch(`/api/orders/${encodeURIComponent(id)}/accept`, { method: 'POST' });
  } catch (e) {
    if (!isApiError(e)) throw e;
    throw new Error(acceptErrorFa(e.status, e.code, e.data.error));
  }
  return { id };
}

/** Accept an offer; on success the caller opens the order. */
export function useAcceptOrder(onAccepted: (id: string) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: acceptOrder,
    onSuccess: ({ id }) => {
      onAccepted(id);
      void qc.invalidateQueries({ queryKey: COURIER_ORDERS_KEY });
      void qc.invalidateQueries({ queryKey: ['orders-available'] });
    },
    onError: () => {
      void qc.invalidateQueries({ queryKey: COURIER_ORDERS_KEY });
      void qc.invalidateQueries({ queryKey: ['orders-available'] });
    },
  });
}

export function formatKm(meters?: number | null): string {
  if (meters === null || meters === undefined) return '—';
  if (meters < 1000) return `${Math.round(meters).toLocaleString('fa-IR')} متر`;
  return `${(Math.round(meters / 100) / 10).toLocaleString('fa-IR')} کیلومتر`;
}

export function relativeTimeFa(iso?: string): string {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60_000);
  if (min < 1) return 'همین الان';
  if (min < 60) return `${min.toLocaleString('fa-IR')} دقیقه پیش`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h.toLocaleString('fa-IR')} ساعت پیش`;
  return new Date(iso).toLocaleDateString('fa-IR', { month: 'short', day: 'numeric' });
}
