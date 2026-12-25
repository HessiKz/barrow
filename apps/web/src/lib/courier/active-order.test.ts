import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { acceptErrorFa, canCourierReportWeight, paymentView } from './active-order.ts';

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

describe('paymentView', () => {
  it('never asks for cash on a fully paid online order', () => {
    assert.equal(paymentView({ paymentStatus: 'paid', paymentMethod: 'online', amountDue: 0 }), 'paid_online');
  });

  it('collects the difference when a dispute raised a paid price', () => {
    assert.equal(paymentView({ paymentStatus: 'paid', paymentMethod: 'online', amountDue: 20000 }), 'extra_cash');
  });

  it('separates cash, unpaid online and unchosen', () => {
    assert.equal(paymentView({ paymentStatus: 'pending', paymentMethod: 'cash' }), 'cash');
    assert.equal(paymentView({ paymentStatus: 'failed', paymentMethod: 'online' }), 'online_unpaid');
    assert.equal(paymentView({ paymentStatus: 'pending' }), 'unpaid');
  });
});

describe('acceptErrorFa', () => {
  it('has a message for each refusal', () => {
    const all = [
      acceptErrorFa(409, 'tier_mismatch'),
      acceptErrorFa(409, undefined, 'courier has active order'),
      acceptErrorFa(409, undefined, 'could not accept'),
      acceptErrorFa(403, undefined, 'kyc_not_approved'),
      acceptErrorFa(500),
    ];
    assert.equal(new Set(all).size, all.length);
  });
});
