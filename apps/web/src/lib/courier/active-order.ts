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

/** Prefer destination nav after pickup; otherwise navigate to origin. */
export function courierNavTarget(status: string): 'origin' | 'destination' {
  if (status === 'picked_up' || status === 'weight_dispute_pending' || status === 'in_transit') {
    return 'destination';
  }
  return 'origin';
}

export type PaymentView =
  /** Online payment covers the fare: take no cash. */
  | 'paid_online'
  /** Paid online, then the price was raised: the difference is collected in cash. */
  | 'extra_cash'
  | 'cash'
  /** Online chosen but not paid yet. */
  | 'online_unpaid'
  /** No payment method chosen yet. */
  | 'unpaid';

/** What the courier should do about money on a live order. */
export function paymentView(order: {
  paymentStatus?: string | null;
  paymentMethod?: string | null;
  amountDue?: number | null;
}): PaymentView {
  if (order.paymentStatus === 'paid' && order.paymentMethod !== 'cash') {
    return (order.amountDue ?? 0) > 0 ? 'extra_cash' : 'paid_online';
  }
  if (order.paymentMethod === 'cash') return 'cash';
  if (order.paymentMethod === 'online') return 'online_unpaid';
  return 'unpaid';
}

/** Persian message for a refused accept, by the error body of POST /api/orders/{id}/accept. */
export function acceptErrorFa(status: number, code?: string, error?: unknown): string {
  if (code === 'tier_mismatch') return 'این سفارش برای نوع وسیلهٔ فعال شما نیست. وسیلهٔ فعال را از بخش «وسیله‌ها» بررسی کنید.';
  if (error === 'courier has active order') return 'یک سفارش فعال دارید. اول همان را تمام کنید.';
  if (error === 'kyc_not_approved') return 'تا تأیید احراز هویت نمی‌توانید سفارش بگیرید.';
  if (error === 'could not accept' || status === 404) return 'این سفارش را سفیر دیگری گرفت یا لغو شد.';
  if (status === 401) return 'برای ادامه دوباره وارد شوید.';
  if (status === 0) return 'ارتباط با سرور برقرار نشد. اینترنت را بررسی و دوباره تلاش کنید.';
  return 'پذیرش سفارش انجام نشد. دوباره تلاش کنید.';
}
