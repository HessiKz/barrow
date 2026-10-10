import { describe, it, expect } from 'vitest';
import { canTransition } from './order-state-machine';

describe('order state machine', () => {
  it('allows placed -> matched', () => {
    expect(canTransition('placed', 'matched')).toBe(true);
  });
  it('allows placed -> cancelled', () => {
    expect(canTransition('placed', 'cancelled')).toBe(true);
  });
  it('allows matched -> picked_up', () => {
    expect(canTransition('matched', 'picked_up')).toBe(true);
  });
  it('allows picked_up -> in_transit', () => {
    expect(canTransition('picked_up', 'in_transit')).toBe(true);
  });
  it('allows matched -> weight_dispute_pending', () => {
    expect(canTransition('matched', 'weight_dispute_pending')).toBe(true);
  });
  it('allows picked_up -> weight_dispute_pending', () => {
    expect(canTransition('picked_up', 'weight_dispute_pending')).toBe(true);
  });
  it('allows in_transit -> weight_dispute_pending', () => {
    expect(canTransition('in_transit', 'weight_dispute_pending')).toBe(true);
  });
  it('allows weight_dispute_pending -> in_transit', () => {
    expect(canTransition('weight_dispute_pending', 'in_transit')).toBe(true);
  });
  it('allows picked_up -> cancelled', () => {
    expect(canTransition('picked_up', 'cancelled')).toBe(true);
  });
  it('allows in_transit -> cancelled', () => {
    expect(canTransition('in_transit', 'cancelled')).toBe(true);
  });
  it('allows in_transit -> delivered', () => {
    expect(canTransition('in_transit', 'delivered')).toBe(true);
  });
  it('allows delivered -> paid', () => {
    expect(canTransition('delivered', 'paid')).toBe(true);
  });
  it('rejects invalid transitions', () => {
    expect(canTransition('placed', 'delivered')).toBe(false);
    expect(canTransition('delivered', 'matched')).toBe(false);
    expect(canTransition('matched', 'delivered')).toBe(false);
  });
  it('rejects transition to same status', () => {
    expect(canTransition('placed', 'placed')).toBe(false);
  });
  it('terminal states: cancelled cannot go anywhere', () => {
    expect(canTransition('cancelled', 'placed')).toBe(false);
    expect(canTransition('closed', 'placed')).toBe(false);
  });
});
