import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { shouldAskLocation } from './location-gate.ts';

describe('shouldAskLocation', () => {
  it('only requires GPS on courier screens', () => {
    assert.equal(shouldAskLocation('/courier'), true);
    assert.equal(shouldAskLocation('/courier/orders/abc'), true);
  });

  it('does not block senders, admins, or public pages', () => {
    assert.equal(shouldAskLocation('/order'), false);
    assert.equal(shouldAskLocation('/order/track/1'), false);
    assert.equal(shouldAskLocation('/dashboard'), false);
    assert.equal(shouldAskLocation('/admin/map'), false);
    assert.equal(shouldAskLocation('/login'), false);
  });
});
