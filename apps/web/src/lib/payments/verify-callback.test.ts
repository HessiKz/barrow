import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { paymentRecheckDelay, verifyPaymentCallback } from './verify-callback.ts';

describe('verifyPaymentCallback', () => {
  it('fails when Authority is missing', async () => {
    const result = await verifyPaymentCallback({
      authority: null,
      status: 'OK',
      verify: async () => {
        throw new Error('should not call');
      },
    });
    assert.equal(result.kind, 'failed');
  });

  it('notifies the backend on NOK then shows cancelled', async () => {
    const calls: Array<{ authority: string; status: string }> = [];
    const result = await verifyPaymentCallback({
      authority: 'A1',
      status: 'NOK',
      verify: async (authority, status) => {
        calls.push({ authority, status });
        return { status: 'cancelled' };
      },
    });
    assert.equal(result.kind, 'cancelled');
    assert.deepEqual(calls, [{ authority: 'A1', status: 'NOK' }]);
  });

  it('retries verify once after a network error', async () => {
    let attempts = 0;
    const result = await verifyPaymentCallback({
      authority: 'A1',
      status: 'OK',
      verify: async () => {
        attempts += 1;
        if (attempts === 1) throw new Error('network');
        return { status: 'success', refId: '99' };
      },
    });
    assert.equal(result.kind, 'success');
    assert.equal(result.refId, '99');
    assert.equal(attempts, 2);
  });

  it('maps a successful gateway verify', async () => {
    const result = await verifyPaymentCallback({
      authority: 'A1',
      status: 'OK',
      verify: async () => ({ status: 'success', refId: '778899', orderId: 'o-1' }),
    });
    assert.equal(result.kind, 'success');
    assert.equal(result.refId, '778899');
    assert.equal(result.orderId, 'o-1');
  });

  it('keeps payment_check_pending as pending, never failed', async () => {
    const result = await verifyPaymentCallback({
      authority: 'A1',
      status: 'OK',
      verify: async () => ({
        status: 'error',
        code: 'payment_check_pending',
        orderId: 'o-2',
        message: 'نتیجهٔ پرداخت هنوز نرسیده است.',
      }),
    });
    assert.equal(result.kind, 'pending');
    assert.equal(result.orderId, 'o-2');
    assert.equal(result.message, 'نتیجهٔ پرداخت هنوز نرسیده است.');
  });

  it('treats a server cancel with a refund note as cancelled and keeps its message', async () => {
    const result = await verifyPaymentCallback({
      authority: 'A1',
      status: 'OK',
      verify: async () => ({ status: 'cancelled', orderId: 'o-3', message: 'بازگشت وجه ثبت شد.' }),
    });
    assert.equal(result.kind, 'cancelled');
    assert.equal(result.message, 'بازگشت وجه ثبت شد.');
  });

  it('shows failed for a gateway error without a pending code', async () => {
    const result = await verifyPaymentCallback({
      authority: 'A1',
      status: 'OK',
      verify: async () => ({ status: 'failed', message: 'پرداخت ناموفق' }),
    });
    assert.equal(result.kind, 'failed');
  });

  it('is pending, not failed, when the server cannot be reached', async () => {
    const result = await verifyPaymentCallback({
      authority: 'A1',
      status: 'OK',
      verify: async () => {
        throw new Error('offline');
      },
    });
    assert.equal(result.kind, 'pending');
  });

  it('is cancelled when the person cancelled and the server cannot be reached', async () => {
    const result = await verifyPaymentCallback({
      authority: 'A1',
      status: 'NOK',
      verify: async () => {
        throw new Error('offline');
      },
    });
    assert.equal(result.kind, 'cancelled');
  });
});

describe('paymentRecheckDelay', () => {
  it('grows, then gives up after a few minutes', () => {
    assert.equal(paymentRecheckDelay(0), 3_000);
    assert.ok((paymentRecheckDelay(3) ?? 0) > (paymentRecheckDelay(0) ?? 0));
    assert.equal(paymentRecheckDelay(12), null);
    assert.equal(paymentRecheckDelay(-1), null);
  });
});
