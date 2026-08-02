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
