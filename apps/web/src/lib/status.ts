/** Persian label and colour tone for every status the API sends. */
export type StatusTone = 'neutral' | 'blue' | 'amber' | 'green' | 'red';
export type StatusKind = 'order' | 'payment' | 'kyc' | 'ticket' | 'dispute';
type Entry = { label: string; tone: StatusTone };

export const STATUS: Record<StatusKind, Record<string, Entry>> = {
  order: {
    placed: { label: 'در انتظار سفیر', tone: 'neutral' },
    matched: { label: 'سفیر پذیرفت', tone: 'blue' },
    picked_up: { label: 'بار تحویل گرفته شد', tone: 'blue' },
    weight_dispute_pending: { label: 'بررسی وزن', tone: 'amber' },
    in_transit: { label: 'در راه مقصد', tone: 'blue' },
    delivered: { label: 'تحویل شد', tone: 'green' },
    paid: { label: 'تسویه شد', tone: 'green' },
    closed: { label: 'پایان‌یافته', tone: 'neutral' },
    cancelled: { label: 'لغو شد', tone: 'red' },
  },
  payment: {
    pending: { label: 'پرداخت‌نشده', tone: 'amber' },
    paid: { label: 'پرداخت شد', tone: 'green' },
    verified: { label: 'پرداخت شد', tone: 'green' },
    failed: { label: 'ناموفق', tone: 'red' },
    refunded: { label: 'برگشت داده شد', tone: 'neutral' },
    cancelled: { label: 'لغو شد', tone: 'red' },
  },
  kyc: {
    pending: { label: 'در انتظار بررسی', tone: 'blue' },
    approved: { label: 'تأیید شده', tone: 'green' },
    rejected: { label: 'رد شده', tone: 'red' },
    needs_in_person_review: { label: 'مراجعهٔ حضوری', tone: 'blue' },
    none: { label: 'ثبت نشده', tone: 'neutral' },
  },
  ticket: {
    open: { label: 'باز', tone: 'blue' },
    answered: { label: 'پاسخ داده شد', tone: 'blue' },
    closed: { label: 'بسته', tone: 'neutral' },
  },
  dispute: {
    pending: { label: 'در انتظار تصمیم', tone: 'amber' },
    accepted: { label: 'پذیرفته شد', tone: 'green' },
    rejected: { label: 'رد شد', tone: 'red' },
  },
};

export function statusOf(kind: StatusKind, status?: string | null): Entry {
  const table = STATUS[kind];
  if (!status) return table.none ?? { label: 'نامشخص', tone: 'neutral' };
  return table[status] ?? { label: 'نامشخص', tone: 'neutral' };
}
