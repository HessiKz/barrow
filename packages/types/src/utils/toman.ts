import { toPersianDigits } from './persian-number';

export function formatToman(amount: number): string {
  const formatted = amount.toLocaleString('fa-IR').replace(/٬/g, '،');
  return `${formatted} ت`;
}

export function formatTomanWithPersianDigits(amount: number): string {
  return toPersianDigits(amount.toLocaleString('fa-IR')) + ' ت';
}
