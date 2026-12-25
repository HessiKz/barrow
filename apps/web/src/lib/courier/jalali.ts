/**
 * Solar Hijri (Jalali) calendar arithmetic. Self-contained so the date picker
 * and its tests do not depend on a bundler (the tests run under `node --test`).
 * Cross-checked against jalaali-js for 1300-1480 AH in development.
 */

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

/** Saturday first, the way Iranian calendars are read. */
export const JALALI_WEEKDAYS_SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'] as const;

export type JalaliDate = { jy: number; jm: number; jd: number };
export type GregorianDate = { gy: number; gm: number; gd: number };

const BREAKS = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];

const div = (a: number, b: number) => Math.trunc(a / b);
const mod = (a: number, b: number) => a - b * div(a, b);

function jalCal(jy: number) {
  const bl = BREAKS.length;
  const gy = jy + 621;
  let leapJ = -14;
  let jp = BREAKS[0];
  let jump = 0;
  if (jy < jp || jy >= BREAKS[bl - 1]) throw new RangeError(`Jalali year ${jy} is out of range`);
  for (let i = 1; i < bl; i++) {
    const jm = BREAKS[i];
    jump = jm - jp;
    if (jy < jm) break;
    leapJ = leapJ + div(jump, 33) * 8 + div(mod(jump, 33), 4);
    jp = jm;
  }
  let n = jy - jp;
  leapJ = leapJ + div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;
  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;
  if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
  let leap = mod(mod(n + 1, 33) - 1, 4);
  if (leap === -1) leap = 4;
  return { leap, gy, march };
}

/** Julian day number of a Gregorian date. */
function g2d(gy: number, gm: number, gd: number) {
  let d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4) + div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408;
  d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  return d;
}

function d2g(jdn: number): GregorianDate {
  let j = 4 * jdn + 139361631;
  j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(mod(j, 1461), 4) * 5 + 308;
  const gd = div(mod(i, 153), 5) + 1;
  const gm = mod(div(i, 153), 12) + 1;
  const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
  return { gy, gm, gd };
}

function j2d(jy: number, jm: number, jd: number) {
  const r = jalCal(jy);
  return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
}

/** Whether a Jalali year has 30 days in Esfand. */
export function isJalaliLeap(jy: number): boolean {
  return jalCal(jy).leap === 0;
}

export function jalaliMonthLength(jy: number, jm: number): number {
  if (jm < 1 || jm > 12) throw new RangeError('month');
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  return isJalaliLeap(jy) ? 30 : 29;
}

export function isValidJalali(jy: number, jm: number, jd: number): boolean {
  if (!Number.isInteger(jy) || !Number.isInteger(jm) || !Number.isInteger(jd)) return false;
  if (jm < 1 || jm > 12 || jd < 1) return false;
  try {
    return jd <= jalaliMonthLength(jy, jm);
  } catch {
    return false;
  }
}

export function gregorianToJalali(gy: number, gm: number, gd: number): JalaliDate {
  const jdn = g2d(gy, gm, gd);
  const gyOut = d2g(jdn).gy;
  let jy = gyOut - 621;
  const r = jalCal(jy);
  const jdn1f = g2d(gyOut, 3, r.march);
  let k = jdn - jdn1f;
  if (k >= 0) {
    if (k <= 185) {
      return { jy, jm: 1 + div(k, 31), jd: mod(k, 31) + 1 };
    }
    k -= 186;
  } else {
    jy -= 1;
    k += 179;
    if (r.leap === 1) k += 1;
  }
  return { jy, jm: 7 + div(k, 30), jd: mod(k, 30) + 1 };
}

export function jalaliToGregorian(jy: number, jm: number, jd: number): GregorianDate {
  return d2g(j2d(jy, jm, jd));
}

/** `YYYY-MM-DD` for a Gregorian date. */
export function isoFromGregorian({ gy, gm, gd }: GregorianDate): string {
  return `${String(gy).padStart(4, '0')}-${String(gm).padStart(2, '0')}-${String(gd).padStart(2, '0')}`;
}

/** Parses `YYYY-MM-DD` (Gregorian, calendar day, no timezone). */
export function parseIsoDate(iso: string): GregorianDate | null {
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

export function jalaliFromIso(iso: string): JalaliDate | null {
  const g = parseIsoDate(iso);
  if (!g) return null;
  return gregorianToJalali(g.gy, g.gm, g.gd);
}

export function isoFromJalali(jy: number, jm: number, jd: number): string | null {
  if (!isValidJalali(jy, jm, jd)) return null;
  return isoFromGregorian(jalaliToGregorian(jy, jm, jd));
}

/** Days since the Julian epoch, for ordering and stepping. */
export function jalaliOrdinal(d: JalaliDate): number {
  return j2d(d.jy, d.jm, d.jd);
}

/** Jalali date from an ordinal produced by jalaliOrdinal. */
export function jalaliFromOrdinal(n: number): JalaliDate {
  const g = d2g(n);
  return gregorianToJalali(g.gy, g.gm, g.gd);
}

/** 0 = Saturday ... 6 = Friday. */
export function jalaliWeekdayIndex(d: JalaliDate): number {
  return (jalaliOrdinal(d) + 2) % 7;
}

/** Calendar cells for a month: null for leading blanks, then day numbers. */
export function jalaliMonthGrid(jy: number, jm: number): (number | null)[] {
  const first = jalaliWeekdayIndex({ jy, jm, jd: 1 });
  const days = jalaliMonthLength(jy, jm);
  const cells: (number | null)[] = Array.from({ length: first }, () => null);
  for (let d = 1; d <= days; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function compareJalali(a: JalaliDate, b: JalaliDate): number {
  return jalaliOrdinal(a) - jalaliOrdinal(b);
}

/** Gregorian date of "now" in Iran (no daylight saving since 2022). */
export function tehranToday(now: Date = new Date()): GregorianDate {
  const t = new Date(now.getTime() + 3.5 * 60 * 60_000);
  return { gy: t.getUTCFullYear(), gm: t.getUTCMonth() + 1, gd: t.getUTCDate() };
}

/** Completed years between a birth date and a day (both Gregorian). */
export function completedYears(birth: GregorianDate, on: GregorianDate): number {
  let age = on.gy - birth.gy;
  if (on.gm < birth.gm || (on.gm === birth.gm && on.gd < birth.gd)) age--;
  return age;
}

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/** Persian digits for display. */
export function persianDigits(value: string | number): string {
  return String(value).replace(/[0-9]/g, (d) => PERSIAN_DIGITS[Number(d)]);
}

/** Latin digits from Persian or Arabic-Indic digits; other characters are dropped. */
export function latinDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

/**
 * Reads a typed Jalali date: "1370/05/12", "۱۳۷۰-۵-۱۲" or "1370 5 12".
 * Returns null when the text is not a real date.
 */
export function parseTypedJalali(text: string): JalaliDate | null {
  const parts = latinDigits(text.trim()).split(/[^0-9]+/).filter(Boolean);
  if (parts.length !== 3) return null;
  const [jy, jm, jd] = parts.map(Number);
  if (parts[0].length !== 4) return null;
  return isValidJalali(jy, jm, jd) ? { jy, jm, jd } : null;
}
