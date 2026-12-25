export const SERVICE_UNAVAILABLE_FA = 'ارتباط با سرور برقرار نشد. کمی بعد دوباره تلاش کنید.';

const ERROR_FA: Record<string, string> = {
  'Service unavailable': SERVICE_UNAVAILABLE_FA,
  'invalid request': 'درخواست نامعتبر است',
  'invalid phone number': 'شماره موبایل معتبر نیست',
  'too many requests': 'دفعات ارسال کد بیش از حد است. کمی بعد دوباره تلاش کنید',
  'wrong code': 'کد تأیید نادرست است',
  'code expired': 'کد منقضی شده. دوباره ارسال کنید',
  'no pending code': 'ابتدا کد تأیید را درخواست کنید',
  'max attempts': 'تعداد تلاش بیش از حد است. کمی بعد دوباره تلاش کنید',
  'method not allowed': 'این درخواست مجاز نیست',
  'invalid role': 'نقش نامعتبر است',
  'purpose must be registration, login, or guardian_consent': 'نوع درخواست نامعتبر است',
  'user creation failed': 'ساخت حساب ناموفق بود. دوباره تلاش کنید',
  'token generation failed': 'ورود انجام نشد. دوباره تلاش کنید',
  'profile unavailable': 'بارگذاری حساب ناموفق بود',
};

export function userErrorFa(raw: unknown): string {
  const text = raw instanceof Error ? raw.message : String(raw ?? '');
  const trimmed = text.trim();
  if (!trimmed) return SERVICE_UNAVAILABLE_FA;
  if (/[\u0600-\u06FF]/.test(trimmed)) return trimmed;
  const mapped = ERROR_FA[trimmed];
  if (mapped) return mapped;
  const hit = Object.entries(ERROR_FA).find(([en]) => trimmed.toLowerCase().includes(en.toLowerCase()));
  return hit ? hit[1] : SERVICE_UNAVAILABLE_FA;
}
