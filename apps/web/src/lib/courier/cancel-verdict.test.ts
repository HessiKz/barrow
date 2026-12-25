import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cancelVerdict } from './cancel-verdict.ts';

describe('cancelVerdict', () => {
  it('no usable answer keeps the original error', () => {
    assert.equal(cancelVerdict({ kind: 'inconclusive' }, 'c1'), null);
  });

  it('403 or 404 on the order counts as released', () => {
    assert.deepEqual(cancelVerdict({ kind: 'gone' }, 'c1'), { released: true });
  });

  it('a cancelled order counts as cancelled, not released', () => {
    assert.deepEqual(cancelVerdict({ kind: 'order', status: 'cancelled', courierId: 'c1' }, 'c1'), { released: false });
    assert.deepEqual(cancelVerdict({ kind: 'order', status: 'cancelled', courierId: null }, 'c1'), { released: false });
  });

  it('the courier was taken off the order counts as released', () => {
    assert.deepEqual(cancelVerdict({ kind: 'order', status: 'placed', courierId: null }, 'c1'), { released: true });
    assert.deepEqual(cancelVerdict({ kind: 'order', status: 'matched', courierId: 'c2' }, 'c1'), { released: true });
  });

  it('the order still with the same courier keeps the original error', () => {
    assert.equal(cancelVerdict({ kind: 'order', status: 'matched', courierId: 'c1' }, 'c1'), null);
    assert.equal(cancelVerdict({ kind: 'order', status: 'in_transit', courierId: 'c1' }, 'c1'), null);
  });

  it('an admin is not released just because the viewer is not the courier', () => {
    // The admin views an order held by c1. Still c1 after the checks: no success.
    assert.equal(cancelVerdict({ kind: 'order', status: 'matched', courierId: 'c1' }, 'c1'), null);
    // Unassigned order, still unassigned: no success either.
    assert.equal(cancelVerdict({ kind: 'order', status: 'placed', courierId: null }, null), null);
    assert.equal(cancelVerdict({ kind: 'order', status: 'placed' }, undefined), null);
  });
});
