/** Statuses that mean the courier is busy with a live delivery. */
export const COURIER_ACTIVE_STATUSES = [
  'matched',
  'picked_up',
  'weight_dispute_pending',
  'in_transit',
] as const;

export type CourierActiveStatus = (typeof COURIER_ACTIVE_STATUSES)[number];

export type CourierOrderLike = {
  id: string;
  status: string;
  originAddress?: string;
  destinationAddress?: string;
  orderNumber?: string;
};

export function isCourierActiveStatus(status: string | null | undefined): boolean {
  return COURIER_ACTIVE_STATUSES.includes(status as CourierActiveStatus);
}

/** Courier can report a weight mismatch until the parcel is delivered. */
export function canCourierReportWeight(status: string | null | undefined): boolean {
  return status === 'matched' || status === 'picked_up' || status === 'in_transit';
}

export function findCourierActiveOrder(
  orders: unknown,
): CourierOrderLike | null {
  if (!Array.isArray(orders)) return null;
  const list = orders as CourierOrderLike[];
  return list.find((o) => o?.id && isCourierActiveStatus(o.status)) ?? null;
}

export function courierStatusLabel(status: string): string {
  const map: Record<string, string> = {
    placed: 'در انتظار سفیر',
    matched: 'حرکت به مبدأ',
    picked_up: 'دریافت بار',
    weight_dispute_pending: 'اختلاف وزن',
    in_transit: 'حرکت به مقصد',
    delivered: 'تحویل شد',
    cancelled: 'لغو شده',
  };
  return map[status] || status;
}

/** Prefer destination nav after pickup; otherwise navigate to origin. */
export function courierNavTarget(status: string): 'origin' | 'destination' {
  if (status === 'picked_up' || status === 'weight_dispute_pending' || status === 'in_transit') {
    return 'destination';
  }
  return 'origin';
}
