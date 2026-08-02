import { describe, it, expect } from 'vitest';
import { toPersianDigits, fromPersianDigits } from './persian-number';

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
