import { toPersianDigits } from './persian-number';

export function roundToman(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const rounded = Math.round(amount / 1000) * 1000;
  return rounded < 1000 ? 1000 : rounded;
}

export function formatToman(amount: number): string {
  const formatted = amount.toLocaleString('fa-IR').replace(/٬/g, '،');
  return `${formatted} ت`;
}

export function formatTomanWithPersianDigits(amount: number): string {
  return toPersianDigits(amount.toLocaleString('fa-IR')) + ' ت';
}
