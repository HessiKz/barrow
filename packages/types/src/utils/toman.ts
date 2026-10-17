import { toPersianDigits } from './persian-number';

export function roundToman(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const rounded = Math.round(amount / 1000) * 1000;
  return rounded < 1000 ? 1000 : rounded;
}

export function formatToman(amount: number): string {
  const formatted = amount.toLocaleString('fa-IR').replace(/٬/g, '،');
  return `${formatted} ت`;
}

export function formatTomanWithPersianDigits(amount: number): string {
  return toPersianDigits(amount.toLocaleString('fa-IR')) + ' ت';
}

/** Customer-facing order fare. Never uses courierPayout (net after commission). */
export type OrderFareFields = {
  quotedPrice?: number | null;
  finalPrice?: number | null;
  courierPayout?: number | null;
};

export function orderFareAmount(order: OrderFareFields): number | null {
  const revised = order.finalPrice;
  const raw = revised != null && revised > 0 ? revised : order.quotedPrice;
  if (raw == null || !Number.isFinite(raw) || raw <= 0) return null;
  return roundToman(raw);
}

export function formatOrderFare(order: OrderFareFields): string {
  const amount = orderFareAmount(order);
  if (amount == null) return '—';
  return formatToman(amount);
}
