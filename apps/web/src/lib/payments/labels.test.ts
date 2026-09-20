import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { courierPaymentLabel, needsOnlinePayAfterAccept } from '../payments/labels.ts';

describe('courierPaymentLabel', () => {
  it('shows paid clearly', () => {
    assert.equal(courierPaymentLabel({ paymentMethod: 'online', paymentStatus: 'paid', paidBy: 'sender' }), 'پرداخت شده');
  });

  it('tells the courier who still owes cash', () => {
    const sender = courierPaymentLabel({ paymentMethod: 'cash', paymentStatus: 'pending', paidBy: 'sender' });
    const recipient = courierPaymentLabel({ paymentMethod: 'cash', paymentStatus: 'pending', paidBy: 'recipient' });
    assert.match(sender, /فرستنده/);
    assert.match(recipient, /گیرنده/);
  });
});

describe('needsOnlinePayAfterAccept', () => {
  it('asks the sender to pay only after a courier accepts', () => {
    assert.equal(needsOnlinePayAfterAccept({ status: 'placed', paymentMethod: 'online', paymentStatus: 'pending', paidBy: 'sender' }), false);
    assert.equal(needsOnlinePayAfterAccept({ status: 'matched', paymentMethod: 'online', paymentStatus: 'pending', paidBy: 'sender' }), true);
    assert.equal(needsOnlinePayAfterAccept({ status: 'matched', paymentMethod: 'online', paymentStatus: 'paid', paidBy: 'sender' }), false);
    assert.equal(needsOnlinePayAfterAccept({ status: 'matched', paymentMethod: 'online', paymentStatus: 'pending', paidBy: 'recipient' }), false);
  });
});
