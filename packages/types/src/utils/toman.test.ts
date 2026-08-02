import { describe, it, expect } from 'vitest';
import { formatToman, formatTomanWithPersianDigits } from './toman';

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
