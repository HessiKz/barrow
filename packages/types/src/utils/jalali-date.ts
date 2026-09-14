import { jalaaliMonthLength, toGregorian, toJalaali } from 'jalaali-js';

export const JALALI_MONTHS = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
] as const;

export const JALALI_WEEKDAYS = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'] as const;

export type JalaliParts = { jy: number; jm: number; jd: number };

function pad2(n: number) {
  return String(n).padStart(2, '0');
}

/** Parse a calendar ISO date (`YYYY-MM-DD`) without timezone shift. */
export function parseISODate(iso: string): { gy: number; gm: number; gd: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const gy = Number(m[1]);
  const gm = Number(m[2]);
  const gd = Number(m[3]);
  if (!gy || gm < 1 || gm > 12 || gd < 1 || gd > 31) return null;
  return { gy, gm, gd };
}

export function gregorianISOToJalali(iso: string): JalaliParts | null {
  const g = parseISODate(iso);
  if (!g) return null;
  try {
    return toJalaali(g.gy, g.gm, g.gd);
  } catch {
    return null;
  }
}

export function jalaliToGregorianISO(jy: number, jm: number, jd: number): string | null {
  try {
    if (!Number.isInteger(jy) || jm < 1 || jm > 12 || jd < 1) return null;
    const dim = jalaaliMonthLength(jy, jm);
    if (jd > dim) return null;
    const g = toGregorian(jy, jm, jd);
    return `${g.gy}-${pad2(g.gm)}-${pad2(g.gd)}`;
  } catch {
    return null;
  }
}

export function jalaliMonthDays(jy: number, jm: number): number {
  return jalaaliMonthLength(jy, jm);
}

/** Saturday = 0 … Friday = 6 for the 1st of the Jalali month. */
export function jalaliMonthStartWeekday(jy: number, jm: number): number {
  const g = toGregorian(jy, jm, 1);
  const dt = new Date(g.gy, g.gm - 1, g.gd);
  // JS: 0 Sun … 6 Sat → Jalali week starts Saturday.
  return (dt.getDay() + 1) % 7;
}

export function formatJalali(date: Date | string): string {
  const d = typeof date === 'string' ? (parseISODate(date) ? dateToLocalFromISO(date) : new Date(date)) : date;
  const j = toJalaali(d);
  return `${j.jy}/${pad2(j.jm)}/${pad2(j.jd)}`;
}

export function formatJalaliFull(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const j = toJalaali(d);
  const hours = pad2(d.getHours());
  const minutes = pad2(d.getMinutes());
  return `${j.jy}/${pad2(j.jm)}/${pad2(j.jd)} ${hours}:${minutes}`;
}

export function formatJalaliPretty(iso: string): string {
  const j = gregorianISOToJalali(iso);
  if (!j) return '';
  const month = JALALI_MONTHS[j.jm - 1] ?? '';
  return `${j.jd} ${month} ${j.jy}`;
}

function dateToLocalFromISO(iso: string): Date {
  const g = parseISODate(iso);
  if (!g) return new Date(iso);
  return new Date(g.gy, g.gm - 1, g.gd);
}
