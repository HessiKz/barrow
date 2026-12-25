export const REF_LOCK_KEY = 'barrow-ref-lock';

export function referralInvitePath(code: string, audience: 'customer' | 'courier') {
  const base = audience === 'courier' ? '/courier-login' : '/login';
  return `${base}?ref=${encodeURIComponent(code)}`;
}

export function normalizeReferralCode(raw: string): string {
  const mapped = raw
    .trim()
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  if (mapped.length < 4 || mapped.length > 16) return '';
  return mapped;
}
