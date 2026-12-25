export const TIER_FA: Record<string, string> = {
  four_wheel: 'گاری',
  hand_cart: 'چرخ‌دستی',
  two_wheel: 'دوچرخه',
  on_foot: 'پیاده',
};

export const ORDER_STATUS_FA: Record<string, string> = {
  placed: 'در انتظار',
  matched: 'قبول‌شده',
  picked_up: 'دریافت شده',
  weight_dispute_pending: 'اختلاف وزن',
  in_transit: 'در مسیر',
  delivered: 'تحویل‌شده',
  paid: 'پرداخت‌شده',
  closed: 'بسته',
  cancelled: 'لغو',
};

export const KYC_FA: Record<string, string> = {
  pending: 'در انتظار',
  approved: 'تأیید شده',
  rejected: 'رد شده',
  needs_in_person_review: 'بررسی حضوری',
};

export const ROLE_FA: Record<string, string> = {
  admin: 'ادمین',
  courier: 'سفیر',
  customer: 'فرستنده',
};

export const PAY_STATUS_FA: Record<string, string> = {
  pending: 'در انتظار',
  paid: 'موفق',
  verified: 'موفق',
  failed: 'ناموفق',
  refunded: 'بازگشت',
  cancelled: 'لغو',
};

export const PAY_METHOD_FA: Record<string, string> = {
  online: 'پرداخت آنلاین',
  cash: 'نقدی',
  wallet: 'کیف پول',
};

export const TICKET_FA: Record<string, string> = {
  open: 'باز',
  answered: 'پاسخ داده شد',
  closed: 'بسته',
};

export const DISPUTE_FA: Record<string, string> = {
  pending: 'در انتظار',
  accepted: 'تأیید شده',
  rejected: 'رد شده',
};

export const AUDIENCE_FA: Record<string, string> = {
  all: 'همه',
  customers: 'فرستندگان',
  couriers: 'سفیران',
};

export const CATEGORY_FA: Record<string, string> = {
  operational: 'عملیاتی',
  promotional: 'تبلیغاتی',
};

export function badgeClass(kind: string): string {
  if (['delivered', 'paid', 'closed', 'approved', 'verified', 'accepted', 'answered', 'success'].includes(kind)) return 'success';
  if (['cancelled', 'failed', 'rejected', 'danger'].includes(kind)) return 'danger';
  if (['placed', 'pending', 'open', 'needs_in_person_review'].includes(kind)) return 'muted';
  return 'mustard';
}

export function displayName(name?: string | null, fallback = 'بدون نام') {
  return name && name.trim() ? name : fallback;
}
