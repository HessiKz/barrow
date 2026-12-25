import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { shouldForgetOnExpiry } from './expiry.ts';

describe('shouldForgetOnExpiry', () => {
  it('keeps what a guest typed', () => {
    assert.equal(shouldForgetOnExpiry({ owner: null, pathname: '/dashboard', firstCheck: true }), false);
  });

  it('forgets an expired account when the app is opened, on any screen', () => {
    for (const pathname of ['/dashboard', '/order', '/order/details']) {
      assert.equal(shouldForgetOnExpiry({ owner: 'u1', pathname, firstCheck: true }), true);
    }
  });

  it('keeps the draft under the login popup of the order flow', () => {
    assert.equal(shouldForgetOnExpiry({ owner: 'u1', pathname: '/order', firstCheck: false }), false);
    assert.equal(shouldForgetOnExpiry({ owner: 'u1', pathname: '/order/details', firstCheck: false }), false);
  });

  it('forgets once the person is outside the order flow', () => {
    assert.equal(shouldForgetOnExpiry({ owner: 'u1', pathname: '/dashboard', firstCheck: false }), true);
    assert.equal(shouldForgetOnExpiry({ owner: 'u1', pathname: '/orders-x', firstCheck: false }), true);
  });
});
