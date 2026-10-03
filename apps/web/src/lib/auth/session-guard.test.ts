import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  decideAuthRedirect,
  requiredRoleForPath,
  customerActionNeedsLogin,
  shouldRewriteRootToSenderApp,
} from './session-guard.ts';

describe('decideAuthRedirect', () => {
  it('does not treat courier login as a protected courier page', () => {
    assert.equal(requiredRoleForPath('/courier-login'), undefined);
    assert.equal(requiredRoleForPath('/courier'), 'courier');
    assert.equal(requiredRoleForPath('/courier/orders'), 'courier');
    assert.equal(decideAuthRedirect('/courier-login', null, requiredRoleForPath('/courier-login')), null);
  });

  it('lets logged-out visitors stay on public screens', () => {
    assert.equal(decideAuthRedirect('/login', null, undefined), null);
    assert.equal(decideAuthRedirect('/courier-login', null, undefined), null);
  });

  it('opens the sender app on the first visit instead of a login wall', () => {
    assert.equal(shouldRewriteRootToSenderApp('/', null), true);
    assert.equal(shouldRewriteRootToSenderApp('/', 'customer'), true);
    assert.equal(shouldRewriteRootToSenderApp('/', 'courier'), false);
    assert.equal(shouldRewriteRootToSenderApp('/', 'admin'), false);
    assert.equal(shouldRewriteRootToSenderApp('/login', null), false);
    assert.equal(decideAuthRedirect('/', null, undefined), '/dashboard');
  });

  it('lets guests explore the sender app without a login wall', () => {
    assert.equal(requiredRoleForPath('/dashboard'), undefined);
    assert.equal(requiredRoleForPath('/order'), undefined);
    assert.equal(requiredRoleForPath('/order/details'), undefined);
    assert.equal(requiredRoleForPath('/customer/orders'), undefined);
    assert.equal(requiredRoleForPath('/register'), undefined);
    assert.equal(decideAuthRedirect('/dashboard', null, undefined), null);
    assert.equal(decideAuthRedirect('/order', null, undefined), null);
    assert.equal(decideAuthRedirect('/customer/wallet', null, undefined), null);
  });

  it('keeps courier login as its own page instead of the sender login', () => {
    assert.equal(decideAuthRedirect('/courier', null, 'courier'), '/courier-login');
    assert.equal(decideAuthRedirect('/courier/radar', null, 'courier'), '/courier-login');
    assert.equal(decideAuthRedirect('/admin', null, 'admin'), '/login');
  });

  it('keeps a logged-in user on their own app instead of the login screens', () => {
    assert.equal(decideAuthRedirect('/', 'customer', undefined), '/dashboard');
    assert.equal(decideAuthRedirect('/login', 'customer', undefined), '/dashboard');
    assert.equal(decideAuthRedirect('/courier-login', 'customer', undefined), '/dashboard');
    assert.equal(decideAuthRedirect('/', 'courier', undefined), '/courier');
    assert.equal(decideAuthRedirect('/', 'admin', undefined), '/admin');
  });

  it('lets a logged-in user stay on matching protected screens', () => {
    assert.equal(decideAuthRedirect('/dashboard', 'customer', 'customer'), null);
    assert.equal(decideAuthRedirect('/order/placed', 'customer', 'customer'), null);
    assert.equal(decideAuthRedirect('/courier', 'courier', 'courier'), null);
    assert.equal(decideAuthRedirect('/admin/kyc', 'admin', 'admin'), null);
  });

  it('does not treat a wrong-role visit as logout', () => {
    assert.equal(decideAuthRedirect('/courier', 'customer', 'courier'), '/dashboard');
    assert.equal(decideAuthRedirect('/admin', 'courier', 'admin'), '/courier');
    assert.equal(decideAuthRedirect('/admin', 'customer', 'admin'), '/dashboard');
  });

  it('lets admins operate the sender and courier panels', () => {
    assert.equal(decideAuthRedirect('/dashboard', 'admin', 'customer'), null);
    assert.equal(decideAuthRedirect('/order', 'admin', 'customer'), null);
    assert.equal(decideAuthRedirect('/courier', 'admin', 'courier'), null);
    assert.equal(decideAuthRedirect('/courier/radar', 'admin', 'courier'), null);
    assert.equal(decideAuthRedirect('/login', 'admin', undefined), '/dashboard');
    assert.equal(decideAuthRedirect('/courier-login', 'admin', undefined), '/courier');
  });

  it('flags account and live-order screens as login-gated actions', () => {
    assert.equal(customerActionNeedsLogin('/dashboard'), false);
    assert.equal(customerActionNeedsLogin('/'), false);
    assert.equal(customerActionNeedsLogin('/order'), false);
    assert.equal(customerActionNeedsLogin('/order/details'), false);
    assert.equal(customerActionNeedsLogin('/customer/orders'), true);
    assert.equal(customerActionNeedsLogin('/order/placed'), true);
    assert.equal(customerActionNeedsLogin('/order/track/abc'), true);
    assert.equal(customerActionNeedsLogin('/register'), true);
  });
});
