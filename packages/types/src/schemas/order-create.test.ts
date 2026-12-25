import { describe, it, expect } from 'vitest';
import { orderCreateSchema } from './order-create';

describe('orderCreateSchema', () => {
  it('validates a correct order', () => {
    const result = orderCreateSchema.safeParse({
      tier: 'on_foot',
      originLat: 35.6892,
      originLng: 51.3890,
      destLat: 35.70,
      destLng: 51.40,
      parcelDescription: 'یک جعبه کتاب',
      declaredWeightKg: 2.5,
      recipientName: 'مریم رضایی',
      recipientPhone: '09123456789',
    });
    expect(result.success).toBe(true);
  });
  it('rejects missing tier', () => {
    const result = orderCreateSchema.safeParse({
      originLat: 35.6892,
      originLng: 51.3890,
      destLat: 35.70,
      destLng: 51.40,
      parcelDescription: 'test',
      declaredWeightKg: 1,
    });
    expect(result.success).toBe(false);
  });
  it('rejects invalid tier value', () => {
    const result = orderCreateSchema.safeParse({
      tier: 'bicycle',
      originLat: 35.6892,
      originLng: 51.3890,
      destLat: 35.70,
      destLng: 51.40,
      parcelDescription: 'test',
      declaredWeightKg: 1,
    });
    expect(result.success).toBe(false);
  });
  it('rejects weight below 0.1', () => {
    const result = orderCreateSchema.safeParse({
      tier: 'on_foot',
      originLat: 35.6892,
      originLng: 51.3890,
      destLat: 35.70,
      destLng: 51.40,
      parcelDescription: 'test',
      declaredWeightKg: 0.01,
    });
    expect(result.success).toBe(false);
  });
});
