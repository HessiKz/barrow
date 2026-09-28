import { describe, it, expect } from 'vitest';
import { quotePriceFromRule } from './quote';

describe('quotePriceFromRule', () => {
  const rule = {
    baseFee: 20000,
    perKmRate: 10000,
    minFee: 25000,
    weightSurchargeThreshold: 10,
    weightSurchargePerKg: 2000,
  };

  it('rounds the quoted price to the nearest thousand toman', () => {
    // 20_000 + 1.42km * 10_000 = 34_200 → 34_000
    expect(quotePriceFromRule(rule, 1420)).toBe(34000);
    // 20_000 + 1.56km * 10_000 = 35_600 → 36_000
    expect(quotePriceFromRule(rule, 1560)).toBe(36000);
  });

  it('applies minFee before rounding', () => {
    // raw 20_000 + 0 = 20_000 → minFee 25_000 → 25_000
    expect(quotePriceFromRule(rule, 0)).toBe(25000);
  });

  it('adds weight surcharge then rounds', () => {
    // 20_000 + 10_000 + (12-10)*2000 = 34_000
    expect(quotePriceFromRule(rule, 1000, 12)).toBe(34000);
  });

  it('returns null when the rule is missing', () => {
    expect(quotePriceFromRule(null, 1000)).toBeNull();
    expect(quotePriceFromRule({ perKmRate: 1000 }, 1000)).toBeNull();
  });

  it('never returns a positive amount below 1000', () => {
    expect(quotePriceFromRule({ baseFee: 1, perKmRate: 0, minFee: null }, 0)).toBe(1000);
  });
});
