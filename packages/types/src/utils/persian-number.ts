const persianDigits: Record<string, string> = {
  '0': '۰', '1': '۱', '2': '۲', '3': '۳', '4': '۴',
  '5': '۵', '6': '۶', '7': '۷', '8': '۸', '9': '۹',
};

export function toPersianDigits(input: string | number): string {
  return String(input).replace(/[0-9]/g, (d: string) => persianDigits[d] ?? d);
}

export function fromPersianDigits(input: string): string {
  const reverse: Record<string, string> = {};
  for (const [k, v] of Object.entries(persianDigits)) reverse[v] = k;
  return String(input).replace(/[۰-۹]/g, (d: string) => reverse[d] ?? d);
}

/** Persian thousands separator (U+066C), used in money and counts. */
export const PERSIAN_THOUSANDS_SEPARATOR = '٬';

/**
 * Rounds to a whole number, writes it with Persian digits and groups thousands with ٬.
 * Does not depend on the runtime's ICU data, so every surface prints the same string.
 */
export function formatPersianNumber(value: number): string {
  const n = Math.round(value);
  const digits = toPersianDigits(Math.abs(n).toFixed(0));
  const grouped = digits.replace(/(?<=[۰-۹])(?=(?:[۰-۹]{3})+$)/g, PERSIAN_THOUSANDS_SEPARATOR);
  return (n < 0 ? '-' : '') + grouped;
}
