/** Card number and sheba: live formatting and checks before the request is sent. */

// Self-contained on purpose: the node test runner imports this file directly.

const PERSIAN = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC = '٠١٢٣٤٥٦٧٨٩';

function persianDigits(value: string | number): string {
  return String(value).replace(/[0-9]/g, (d) => PERSIAN[Number(d)]);
}

function latinDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (d) => String(PERSIAN.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(ARABIC.indexOf(d)));
}

export function cardDigits(raw: string): string {
  return latinDigits(raw).replace(/\D/g, '').slice(0, 16);
}

/** 1234 5678 9012 3456, Persian digits for display. */
export function formatCard(raw: string): string {
  return persianDigits(cardDigits(raw).replace(/(\d{4})(?=\d)/g, '$1 '));
}

/** Luhn check, which Iranian bank cards follow. */
export function isLuhnValid(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (double) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    double = !double;
  }
  return sum % 10 === 0;
}

export function cardError(raw: string): string | null {
  const d = cardDigits(raw);
  if (!d) return 'شماره کارت را وارد کنید';
  if (d.length < 16) return `شماره کارت ${persianDigits(16)} رقم است؛ ${persianDigits(16 - d.length)} رقم دیگر مانده`;
  if (!isLuhnValid(d)) return 'شماره کارت درست نیست. آن را دوباره بررسی کنید';
  return null;
}

/** Sheba digits after IR (24 of them). */
export function shebaDigits(raw: string): string {
  let s = latinDigits(raw).toUpperCase().replace(/\s+/g, '');
  if (s.startsWith('IR')) s = s.slice(2);
  return s.replace(/\D/g, '').slice(0, 24);
}

/** IR12 3456 7890 1234 5678 9012 34, the shape people copy from their bank app. */
export function formatSheba(raw: string): string {
  const d = shebaDigits(raw);
  if (!d && !/^\s*ir/i.test(raw)) return '';
  const groups = d.replace(/(\d{4})(?=\d)/g, '$1 ');
  return persianDigits(`IR${d ? ' ' + groups : ''}`);
}

/** ISO 13616 mod-97 check: IR + 2 check digits + 22 account digits. */
export function isShebaChecksumValid(digits24: string): boolean {
  const moved = `${digits24.slice(2)}1827${digits24.slice(0, 2)}`;
  // Work in chunks so the number never leaves safe integer range.
  let rem = 0;
  for (let i = 0; i < moved.length; i += 7) {
    rem = Number(`${rem}${moved.slice(i, i + 7)}`) % 97;
  }
  return rem === 1;
}

export function shebaError(raw: string): string | null {
  const d = shebaDigits(raw);
  if (!d) return 'شماره شبا را وارد کنید';
  if (d.length < 24) return `شبا ${persianDigits(24)} رقم بعد از IR دارد؛ ${persianDigits(24 - d.length)} رقم دیگر مانده`;
  if (!isShebaChecksumValid(d)) return 'شماره شبا درست نیست. آن را از اپ بانک خود کپی کنید';
  return null;
}

/** Digits and IR prefix the API expects. */
export function shebaForApi(raw: string): string {
  return `IR${shebaDigits(raw)}`;
}
