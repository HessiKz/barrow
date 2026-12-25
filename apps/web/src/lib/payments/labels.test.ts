import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { courierPaymentLabel, needsOnlinePayAfterAccept, needsPaymentChoice, needsWalletPayAfterAccept } from '../payments/labels.ts';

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

describe('needsPaymentChoice', () => {
  it('shows the choice only after the courier accepts and before a method is set', () => {
    assert.equal(needsPaymentChoice({ status: 'placed', paymentStatus: 'pending', paidBy: 'sender' }), false);
    assert.equal(needsPaymentChoice({ status: 'matched', paymentStatus: 'pending', paidBy: 'sender' }), true);
    assert.equal(needsPaymentChoice({ status: 'matched', paymentMethod: 'online', paymentStatus: 'pending', paidBy: 'sender' }), false);
    assert.equal(needsPaymentChoice({ status: 'matched', paymentMethod: 'cash', paymentStatus: 'pending', paidBy: 'sender' }), false);
    assert.equal(needsPaymentChoice({ status: 'matched', paymentStatus: 'paid', paidBy: 'sender' }), false);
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

describe('needsWalletPayAfterAccept', () => {
  it('keeps sender wallet pay off', () => {
    assert.equal(needsWalletPayAfterAccept({ status: 'matched', paymentStatus: 'pending', paidBy: 'sender' }), false);
    assert.equal(needsWalletPayAfterAccept({ status: 'matched', paymentMethod: 'wallet', paymentStatus: 'pending', paidBy: 'sender' }), false);
  });
});

describe('amountStillDue', () => {
  it('uses the server amount due, including after a price increase', async () => {
    const { amountStillDue } = await import('../payments/labels.ts');
    assert.equal(amountStillDue({ paymentStatus: 'pending', amountDue: 62000, quotedPrice: 50000 }), 62000);
    assert.equal(amountStillDue({ paymentStatus: 'paid', amountDue: 0, quotedPrice: 50000 }), 0);
    assert.equal(amountStillDue({ paymentStatus: 'pending', quotedPrice: 50000, finalPrice: 60000 }), 60000);
    assert.equal(amountStillDue({ paymentStatus: 'pending' }), 0);
  });
});
