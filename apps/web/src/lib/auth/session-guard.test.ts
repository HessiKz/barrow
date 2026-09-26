import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decideAuthRedirect, requiredRoleForPath } from './session-guard.ts';

describe('decideAuthRedirect', () => {
  it('does not treat courier login as a protected courier page', () => {
    assert.equal(requiredRoleForPath('/courier-login'), undefined);
    assert.equal(requiredRoleForPath('/courier'), 'courier');
    assert.equal(requiredRoleForPath('/courier/orders'), 'courier');
    assert.equal(decideAuthRedirect('/courier-login', null, requiredRoleForPath('/courier-login')), null);
  });

  it('lets logged-out visitors stay on public screens', () => {
    assert.equal(decideAuthRedirect('/', null, undefined), null);
    assert.equal(decideAuthRedirect('/login', null, undefined), null);
    assert.equal(decideAuthRedirect('/courier-login', null, undefined), null);
  });

  it('sends logged-out visitors to login for protected screens', () => {
    assert.equal(decideAuthRedirect('/dashboard', null, 'customer'), '/login');
    assert.equal(decideAuthRedirect('/courier', null, 'courier'), '/login');
    assert.equal(decideAuthRedirect('/admin', null, 'admin'), '/login');
  });

  it('keeps a logged-in user on their own app instead of the login screens', () => {
    assert.equal(decideAuthRedirect('/', 'customer', undefined), '/dashboard');
    assert.equal(decideAuthRedirect('/login', 'customer', undefined), '/dashboard');
    assert.equal(decideAuthRedirect('/courier-login', 'customer', undefined), '/dashboard');
    assert.equal(decideAuthRedirect('/', 'courier', undefined), '/courier');
    assert.equal(decideAuthRedirect('/login', 'admin', undefined), '/admin');
  });

  it('lets a logged-in user stay on matching protected screens', () => {
    assert.equal(decideAuthRedirect('/dashboard', 'customer', 'customer'), null);
    assert.equal(decideAuthRedirect('/order/placed', 'customer', 'customer'), null);
    assert.equal(decideAuthRedirect('/courier', 'courier', 'courier'), null);
    assert.equal(decideAuthRedirect('/admin/kyc', 'admin', 'admin'), null);
  });

  it('does not treat a wrong-role visit as logout', () => {
    assert.equal(decideAuthRedirect('/dashboard', 'admin', 'customer'), '/admin');
    assert.equal(decideAuthRedirect('/courier', 'customer', 'courier'), '/dashboard');
    assert.equal(decideAuthRedirect('/admin', 'courier', 'admin'), '/courier');
    assert.equal(decideAuthRedirect('/register', 'admin', 'customer'), '/admin');
  });
});
