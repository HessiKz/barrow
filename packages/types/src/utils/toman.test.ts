import { describe, it, expect } from 'vitest';
import { formatOrderFare, formatToman, formatTomanWithPersianDigits, orderFareAmount, roundToman } from './toman';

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
    expect(result).toContain('تومان');
  });
  it('formats zero', () => {
    expect(formatToman(0)).toBe('۰ تومان');
  });
  it('groups thousands with the Persian separator ٬', () => {
    expect(formatToman(1052900)).toBe('۱٬۰۵۲٬۹۰۰ تومان');
    expect(formatToman(50000)).toBe('۵۰٬۰۰۰ تومان');
  });
});

describe('orderFareAmount', () => {
  it('shows the same fare for sender and courier when payout differs', () => {
    const order = { quotedPrice: 45200, finalPrice: null as number | null, courierPayout: 38000 };
    const sender = orderFareAmount(order);
    const courier = orderFareAmount(order);
    expect(sender).toBe(45000);
    expect(courier).toBe(sender);
  });

  it('prefers finalPrice over quotedPrice and ignores courierPayout', () => {
    expect(
      orderFareAmount({ quotedPrice: 50000, finalPrice: 62300, courierPayout: 41000 }),
    ).toBe(62000);
  });

  it('returns null when both fare fields are missing', () => {
    expect(orderFareAmount({ courierPayout: 38000 })).toBeNull();
  });

  it('ignores a zero final price and keeps the quoted fare', () => {
    expect(orderFareAmount({ quotedPrice: 45000, finalPrice: 0, courierPayout: 30000 })).toBe(45000);
  });
});

describe('formatOrderFare', () => {
  it('formats the shared fare, not payout', () => {
    expect(formatOrderFare({ quotedPrice: 50000, courierPayout: 41000 })).toBe(formatToman(50000));
  });
});
