import { JALALI_MONTHS, formatJalali, toPersianDigits } from '@barrow/types';

/** Order status groups and helpers for the customer pages. Pure, so they are tested with node:test. */

export const ACTIVE_STATUSES = ['placed', 'matched', 'picked_up', 'in_transit', 'weight_dispute_pending'] as const;
const DONE_STATUSES = ['delivered', 'paid', 'closed'] as const;

export type OrderFilter = 'all' | 'active' | 'done' | 'cancelled';
export const ORDER_FILTERS: OrderFilter[] = ['all', 'active', 'done', 'cancelled'];

export function parseOrderFilter(value: string | null | undefined): OrderFilter {
  return ORDER_FILTERS.includes(value as OrderFilter) ? (value as OrderFilter) : 'all';
}

export function isActiveOrder(status?: string | null): boolean {
  return (ACTIVE_STATUSES as readonly string[]).includes(status ?? '');
}

export function isDoneOrder(status?: string | null): boolean {
  return (DONE_STATUSES as readonly string[]).includes(status ?? '');
}

export function isCancelledOrder(status?: string | null): boolean {
  return status === 'cancelled';
}

/** Finished for good: no more tracking, and the summary view applies. */
export function isFinishedOrder(status?: string | null): boolean {
  return isDoneOrder(status) || isCancelledOrder(status);
}

export function matchesFilter(status: string | null | undefined, filter: OrderFilter): boolean {
  switch (filter) {
    case 'active':
      return isActiveOrder(status);
    case 'done':
      return isDoneOrder(status);
    case 'cancelled':
      return isCancelledOrder(status);
    default:
      return true;
  }
}

/** The API closes chat for cancelled, paid and closed orders. A delivered order still allows messages. */
export function isChatClosed(status?: string | null): boolean {
  return status === 'cancelled' || status === 'paid' || status === 'closed';
}

/** Stages from placing to delivery. The dispute state sits between pickup and transit. */
export const STAGE_LABELS = ['ثبت سفارش', 'سفیر', 'دریافت بار', 'در مسیر', 'تحویل'] as const;

export function progressIndex(status?: string | null): number {
  if (status === 'weight_dispute_pending') return 2;
  switch (status) {
    case 'matched':
      return 1;
    case 'picked_up':
      return 2;
    case 'in_transit':
      return 3;
    case 'delivered':
    case 'paid':
    case 'closed':
      return 4;
    default:
      return 0;
  }
}

/** Progress from 0 to 1 for the route line. */
export function progressFraction(status?: string | null): number {
  return progressIndex(status) / (STAGE_LABELS.length - 1);
}

/** The vehicle is carrying the load now, so its wheels turn. */
export function isVehicleMoving(status?: string | null): boolean {
  return status === 'picked_up' || status === 'in_transit';
}

/** One line for the person: what the order is doing right now. */
export function statusHint(status?: string | null): string {
  switch (status) {
    case 'placed':
      return 'در حال پیدا کردن نزدیک‌ترین سفیر';
    case 'matched':
      return 'سفیر به سمت مبدأ حرکت می‌کند';
    case 'picked_up':
      return 'بار تحویل گرفته شد و به زودی حرکت می‌کند';
    case 'weight_dispute_pending':
      return 'وزن بسته با اعلام شما فرق دارد. لطفاً بررسی کنید';
    case 'in_transit':
      return 'سفیر در راه مقصد است';
    case 'delivered':
      return 'بار رسید';
    case 'paid':
    case 'closed':
      return 'این سفارش تمام شده است';
    case 'cancelled':
      return 'این سفارش لغو شده است';
    default:
      return 'وضعیت سفارش را دنبال کنید';
  }
}

/**
 * «بار را ساعت ۱۰:۲۴ برداشت» when it was today, «بار را دیروز ساعت ۱۰:۲۴ برداشت» the day before,
 * and the date otherwise. Calendar days, in the viewer's time zone.
 */
export function pickedUpLine(iso: string, now = new Date()): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return 'بار را برداشت';
  const time = toPersianDigits(`${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`);
  const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((dayStart(now) - dayStart(at)) / 86_400_000);
  if (days === 0) return `بار را ساعت ${time} برداشت`;
  if (days === 1) return `بار را دیروز ساعت ${time} برداشت`;
  const [y, m, d] = formatJalali(at).split('/').map(Number);
  const [ny] = formatJalali(now).split('/').map(Number);
  const date = `${d} ${JALALI_MONTHS[m - 1]}${y === ny ? '' : ` ${y}`}`;
  return `بار را ${toPersianDigits(date)} برداشت`;
}
