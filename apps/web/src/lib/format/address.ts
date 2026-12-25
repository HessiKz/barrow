import { toPersianDigits } from '@barrow/types';

/** An address as printed: normalises Latin digits («پلاک 21») and Latin «tehran». */
export function faAddress(address?: string | null): string {
  if (!address) return '';
  return toPersianDigits(address.replace(/\btehran\b/gi, 'تهران'));
}

const STREET = /^(خیابان|کوچه|بلوار|میدان|بزرگراه|اتوبان|جاده|بن[\u200c ]?بست|کوی|پلاک|نزدیک)\s/;
// An address that ends in one of these was written from small to large.
const CITY = /^(تهران|مشهد|اصفهان|شیراز|تبریز|کرج|قم|اهواز|کرمانشاه|ارومیه|رشت|زاهدان|کرمان|همدان|یزد|اردبیل|بندرعباس|اراک|اسلامشهر|قزوین|زنجان|ساری|گرگان)$/;
const AREA = /^(منطقه|ناحیه|استان|شهرستان)\s/;

function partsOf(address?: string | null): string[] {
  return faAddress(address)
    .split(/[،,]/)
    .map((p) => p.trim().replace(/\s+/g, ' '))
    .filter(Boolean);
}

/** Older addresses run from small to large: «خیابان امام خمینی، منطقه ۱۱، تهران». */
function largeFirst(parts: string[]): string[] {
  const first = parts[0] ?? '';
  const last = parts[parts.length - 1] ?? '';
  const smallFirst = parts.length > 1 && ((STREET.test(first) && !STREET.test(last)) || last.startsWith('استان ') || (CITY.test(last) && !CITY.test(first)));
  return smallFirst ? [...parts].reverse() : parts;
}

/** What an order keeps: the full address from large to small, then the label, each part once. */
export function fullAddress(label?: string | null, address?: string | null): string {
  const parts: string[] = [];
  for (const p of [...largeFirst(partsOf(address)), ...partsOf(label)]) {
    if (!parts.includes(p)) parts.push(p);
  }
  return parts.join('، ');
}

/** One line for lists and the road: the last two parts after the city and district, «کوچه گلستان، پلاک ۱۲». */
export function shortAddress(address?: string | null): string {
  const parts = partsOf(address);
  if (parts.length <= 2) return parts.join('، ');
  const ordered = largeFirst(parts);
  let from = 0;
  ordered.forEach((p, i) => {
    if (AREA.test(p)) from = i + 1;
  });
  return (from < ordered.length ? ordered.slice(from) : ordered).slice(-2).join('، ');
}
