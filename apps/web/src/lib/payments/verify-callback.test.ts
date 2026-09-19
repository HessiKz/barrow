import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { verifyPaymentCallback } from './verify-callback.ts';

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
      verify: async () => ({ status: 'success', refId: '778899' }),
    });
    assert.equal(result.kind, 'success');
    assert.equal(result.refId, '778899');
  });
});
