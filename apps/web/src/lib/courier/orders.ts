export type CourierOrder = {
  id: string;
  orderNumber?: string;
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
  courierPayout?: number;
  paymentMethod?: string;
  paymentStatus?: string;
  paidBy?: string;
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
};

export function asOrderList(data: unknown): CourierOrder[] {
  return Array.isArray(data) ? (data as CourierOrder[]) : [];
}

export function acceptErrorFa(error: unknown): string {
  if (error === 'courier has active order') return 'سفارش فعال داری؛ اول همان را تمام کن';
  if (error === 'kyc_not_approved') return 'تا تأیید نهایی احراز هویت، امکان پذیرش سفارش نیست';
  if (error === 'could not accept' || error === 'order not found') return 'این سفارش دیگر در دسترس نیست';
  return 'پذیرش سفارش ناموفق بود';
}

export async function acceptOrder(id: string): Promise<{ id: string }> {
  const r = await fetch(`/api/orders/${encodeURIComponent(id)}/accept`, { method: 'POST' });
  const body = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) throw new Error(acceptErrorFa(body.error));
  return { id };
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
