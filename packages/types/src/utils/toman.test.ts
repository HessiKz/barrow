import { describe, it, expect } from 'vitest';
import { formatToman, formatTomanWithPersianDigits, roundToman } from './toman';

describe('roundToman', () => {
  it('drops leftover rials to the nearest thousand', () => {
    expect(roundToman(45200)).toBe(45000);
    expect(roundToman(45600)).toBe(46000);
    expect(roundToman(1000)).toBe(1000);
    expect(roundToman(1)).toBe(1000);
    expect(roundToman(0)).toBe(0);
  });
});

describe('formatToman', () => {
  it('formats amount in tomans', () => {
    const result = formatToman(50000);
    expect(result).toContain('۵۰');
    expect(result).toContain('ت');
  });
  it('formats zero', () => {
    expect(formatToman(0)).toContain('ت');
  });
});
