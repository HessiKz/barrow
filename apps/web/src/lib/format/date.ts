import { JALALI_MONTHS, formatJalali, toPersianDigits } from '@barrow/types';

export type DateMode = 'auto' | 'relative' | 'date' | 'datetime';

function parts(date: Date) {
  const [year, month, day] = formatJalali(date).split('/').map(Number);
  return { year, month, day };
}

const time = (date: Date) =>
  toPersianDigits(`${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`);

/** «۳ دی» and, in another year, «۳ دی ۱۴۰۴». */
export function formatDate(date: Date, now = new Date()): string {
  const d = parts(date);
  const text = `${d.day} ${JALALI_MONTHS[d.month - 1]}`;
  return toPersianDigits(d.year === parts(now).year ? text : `${text} ${d.year}`);
}

export function formatDateTime(date: Date, now = new Date()): string {
  return `${formatDate(date, now)}، ${time(date)}`;
}

/** Relative when under a day old (or always with `force`), else date and time. */
export function formatRelative(date: Date, force = false, now = new Date()): string {
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 0 && minutes > -2) return 'همین حالا';
  if (minutes >= 0) {
    if (minutes < 1) return 'همین حالا';
    if (minutes < 60) return `${toPersianDigits(minutes)} دقیقه پیش`;
    if (minutes < 24 * 60) return `${toPersianDigits(Math.floor(minutes / 60))} ساعت پیش`;
    if (force) return `${toPersianDigits(Math.floor(minutes / 1440))} روز پیش`;
  }
  return formatDateTime(date, now);
}
