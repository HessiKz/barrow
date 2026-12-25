/** Registration rules shared by the steps. The server decides; these only save a round trip. */

// Self-contained on purpose: the node test runner imports this file directly, so it cannot import sibling modules.

type GregorianDate = { gy: number; gm: number; gd: number };

function parseIsoDate(iso: string): GregorianDate | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const gy = Number(m[1]);
  const gm = Number(m[2]);
  const gd = Number(m[3]);
  if (gm < 1 || gm > 12 || gd < 1 || gd > 31) return null;
  const real = new Date(Date.UTC(gy, gm - 1, gd));
  if (real.getUTCDate() !== gd || real.getUTCMonth() !== gm - 1) return null;
  return { gy, gm, gd };
}

function tehranToday(now: Date = new Date()): GregorianDate {
  const t = new Date(now.getTime() + 3.5 * 60 * 60_000);
  return { gy: t.getUTCFullYear(), gm: t.getUTCMonth() + 1, gd: t.getUTCDate() };
}

function completedYears(birth: GregorianDate, on: GregorianDate): number {
  let age = on.gy - birth.gy;
  if (on.gm < birth.gm || (on.gm === birth.gm && on.gd < birth.gd)) age--;
  return age;
}

export const MIN_AGE = 15;
export const GUARDIAN_AGE = 18;
export const MAX_AGE = 90;

export type AgeBand = 'unknown' | 'blocked' | 'minor' | 'adult' | 'too_old';

export function ageBandOf(birthIso: string, today: GregorianDate = tehranToday()): { band: AgeBand; years: number } {
  const birth = parseIsoDate(birthIso);
  if (!birth) return { band: 'unknown', years: -1 };
  const years = completedYears(birth, today);
  if (years < 0) return { band: 'unknown', years };
  if (years < MIN_AGE) return { band: 'blocked', years };
  if (years > MAX_AGE) return { band: 'too_old', years };
  if (years < GUARDIAN_AGE) return { band: 'minor', years };
  return { band: 'adult', years };
}

/** Guardian mobile in 09xxxxxxxxx form, or null. */
export function normalizeMobile(raw: string): string | null {
  const d = raw.replace(/\D/g, '');
  const m = /^(?:0098|098|98|0)?(9\d{9})$/.exec(d);
  return m ? `0${m[1]}` : null;
}

export function guardianPhoneError(mobile: string, ownPhone?: string | null): string | null {
  if (!normalizeMobile(mobile)) return 'شماره موبایل سرپرست را درست وارد کنید (۰۹ و ۱۱ رقم)';
  if (ownPhone && normalizeMobile(ownPhone) === normalizeMobile(mobile)) {
    return 'شماره سرپرست باید شماره‌ای جدا از شماره خودتان باشد';
  }
  return null;
}

export type SubmitNext = 'identity' | 'guardian' | 'documents' | 'terms' | 'support' | 'stay';

export type SubmitFailure = { text: string; next: SubmitNext };

/** Turns a failed submit into a Persian message and the step to fix. */
export function submitFailure(code: string | undefined, message: string | undefined): SubmitFailure {
  switch (code) {
    case 'guardian_otp_required':
      return { text: 'کد تأیید سرپرست دیگر معتبر نیست. دوباره کد بگیرید.', next: 'guardian' };
    case 'birth_date_required':
      return { text: 'تاریخ تولد را وارد کنید.', next: 'identity' };
    case 'kyc_retry_limit':
      return { text: 'دفعات مجاز ارسال دوباره تمام شده. با پشتیبانی تماس بگیرید.', next: 'support' };
    default:
      break;
  }
  const text = (message ?? '').trim();
  if (/رضایت|سرپرست|ولی/.test(text)) return { text: text || 'اطلاعات سرپرست را بررسی کنید.', next: 'guardian' };
  if (/مدارک|عکس|ویدئو|ویدیو|تصویر/.test(text)) return { text, next: 'documents' };
  if (/تاریخ تولد|زیر ۱۵|کد ملی|نام و نام/.test(text)) return { text, next: 'identity' };
  if (/قوانین/.test(text)) return { text, next: 'terms' };
  return { text: text || 'ثبت نهایی انجام نشد. دوباره تلاش کنید.', next: 'stay' };
}
