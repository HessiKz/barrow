import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { canCourierReportWeight } from './active-order.ts';

describe('canCourierReportWeight', () => {
  it('is allowed before, at, and after pickup', () => {
    assert.equal(canCourierReportWeight('matched'), true);
    assert.equal(canCourierReportWeight('picked_up'), true);
    assert.equal(canCourierReportWeight('in_transit'), true);
  });

  it('is hidden once the trip is over or already disputed', () => {
    assert.equal(canCourierReportWeight('weight_dispute_pending'), false);
    assert.equal(canCourierReportWeight('delivered'), false);
    assert.equal(canCourierReportWeight('cancelled'), false);
  });
});
