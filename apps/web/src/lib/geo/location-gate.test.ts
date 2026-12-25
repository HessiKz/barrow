import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isCourierPath, shouldAskLocation } from './location-gate.ts';

describe('shouldAskLocation', () => {
  it('requires GPS on arrival on a trip only', () => {
    for (const path of ['/courier/orders/abc', '/courier/orders/abc/', '/courier/orders/abc/deliver?x=1']) {
      assert.equal(shouldAskLocation(path), true, path);
    }
  });

  it('does not ask on arrival at home, radar, sign-in, registration or account screens', () => {
    for (const path of [
      '/courier',
      '/courier/',
      '/courier?tab=1',
      '/courier/radar',
      '/courier-login',
      '/courier/register/documents',
      '/courier/register/guardian',
      '/courier/kyc/pending',
      '/courier/orders',
      '/courier/history',
      '/courier/earnings',
      '/courier/settings/bank',
      '/courier/support',
      '/courier/terms',
    ]) {
      assert.equal(shouldAskLocation(path), false, path);
    }
  });

  it('does not block senders, admins, or public pages', () => {
    for (const path of ['/', '/order', '/order/track/1', '/dashboard', '/admin/map', '/login', '/couriers', '/courier-x/radar']) {
      assert.equal(shouldAskLocation(path), false, path);
    }
  });

  it('matches whole segments only', () => {
    assert.equal(isCourierPath('/courier/history'), true);
    assert.equal(isCourierPath('/courier-login'), false);
    assert.equal(isCourierPath('/couriers'), false);
  });
});
