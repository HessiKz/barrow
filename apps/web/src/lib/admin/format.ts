/**
 * Number formats of the admin panel. The shared formatters were changed for the
 * redesigned customer and courier screens; the panel keeps its own.
 */
import { orderFareAmount, toPersianDigits, type OrderFareFields } from '@barrow/types';

export function formatToman(amount: number): string {
  return `${amount.toLocaleString('fa-IR').replace(/٬/g, '،')} ت`;
}

export function formatOrderFare(order: OrderFareFields): string {
  const amount = orderFareAmount(order);
  return amount == null ? '—' : formatToman(amount);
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

