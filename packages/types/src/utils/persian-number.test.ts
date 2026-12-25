import { describe, it, expect } from 'vitest';
import { formatPersianNumber, toPersianDigits, fromPersianDigits } from './persian-number';

describe('toPersianDigits', () => {
  it('converts Latin digits to Persian', () => {
    expect(toPersianDigits('09123456789')).toBe('۰۹۱۲۳۴۵۶۷۸۹');
  });
  it('converts numbers', () => {
    expect(toPersianDigits(123)).toBe('۱۲۳');
  });
  it('handles mixed content', () => {
    expect(toPersianDigits('PB-1024')).toBe('PB-۱۰۲۴');
  });
  it('returns empty string for empty input', () => {
    expect(toPersianDigits('')).toBe('');
  });
  it('handles non-digit characters unchanged', () => {
    expect(toPersianDigits('abc')).toBe('abc');
  });
});

describe('fromPersianDigits', () => {
  it('converts Persian digits to Latin', () => {
    expect(fromPersianDigits('۰۹۱۲')).toBe('0912');
  });
  it('handles mixed Persian/Latin', () => {
    expect(fromPersianDigits('PB-۱۰۲۴')).toBe('PB-1024');
  });
});

describe('formatPersianNumber', () => {
  it('groups thousands with the Persian separator and Persian digits', () => {
    expect(formatPersianNumber(1052900)).toBe('۱٬۰۵۲٬۹۰۰');
    expect(formatPersianNumber(1000)).toBe('۱٬۰۰۰');
  });
  it('leaves short numbers alone', () => {
    expect(formatPersianNumber(0)).toBe('۰');
    expect(formatPersianNumber(999)).toBe('۹۹۹');
  });
  it('rounds and keeps the sign', () => {
    expect(formatPersianNumber(1234.4)).toBe('۱٬۲۳۴');
    expect(formatPersianNumber(-45000)).toBe('-۴۵٬۰۰۰');
  });
});
