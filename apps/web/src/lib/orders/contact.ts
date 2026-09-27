import { fromPersianDigits, toPersianDigits } from '@barrow/types';

export function formatOrderNumber(value?: string | null): string {
  if (!value) return '—';
  return toPersianDigits(value);
}

export function telHref(phone?: string | null): string | undefined {
  if (!phone) return undefined;
  const digits = fromPersianDigits(phone).replace(/\D/g, '');
  if (digits.startsWith('98') && digits.length >= 12) return `tel:+${digits}`;
  if (digits.startsWith('0') && digits.length === 11) return `tel:+98${digits.slice(1)}`;
  if (digits.length === 10) return `tel:+98${digits}`;
  return undefined;
}

export type OrderParty = {
  name?: string;
  phone?: string;
  photo?: string;
};

export type OrderCourierInfo = OrderParty & {
  tier?: string;
  rating?: number | null;
};

export function courierTierLabel(tier?: string): string {
  if (tier === 'four_wheel') return 'گاری';
  if (tier === 'hand_cart') return 'چرخ‌دستی';
  if (tier === 'two_wheel') return 'دوچرخه';
  if (tier === 'on_foot') return 'پیاده';
  return '';
}
