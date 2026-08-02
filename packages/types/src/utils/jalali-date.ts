import { toJalaali } from 'jalaali-js';

export function formatJalali(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const j = toJalaali(d);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${j.jy}/${pad(j.jm)}/${pad(j.jd)}`;
}

export function formatJalaliFull(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const j = toJalaali(d);
  const pad = (n: number) => String(n).padStart(2, '0');
  const hours = pad(d.getHours());
  const minutes = pad(d.getMinutes());
  return `${j.jy}/${pad(j.jm)}/${pad(j.jd)} ${hours}:${minutes}`;
}
