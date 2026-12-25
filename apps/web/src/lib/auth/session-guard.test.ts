import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  decideAuthRedirect,
  requiredRoleForPath,
  resolvePostLoginPath,
  customerActionNeedsLogin,
  shouldRewriteRootToSenderApp,
  loginReturnQuery,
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

  it('bounces only the same-side login page and allows opening the other side login', () => {
    assert.equal(decideAuthRedirect('/', 'customer', undefined), '/dashboard');
    assert.equal(decideAuthRedirect('/login', 'customer', undefined), '/dashboard');
    assert.equal(decideAuthRedirect('/login/', 'customer', undefined), '/dashboard');
    assert.equal(decideAuthRedirect('/courier-login', 'customer', undefined), null);
    assert.equal(decideAuthRedirect('/courier-login/', 'customer', undefined), null);

    assert.equal(decideAuthRedirect('/', 'courier', undefined), '/courier');
    assert.equal(decideAuthRedirect('/courier-login', 'courier', undefined), '/courier');
    assert.equal(decideAuthRedirect('/courier-login/', 'courier', undefined), '/courier');
    assert.equal(decideAuthRedirect('/login', 'courier', undefined), null);
    assert.equal(decideAuthRedirect('/login/', 'courier', undefined), null);

    assert.equal(decideAuthRedirect('/', 'admin', undefined), '/admin');
  });

  it('lets a logged-in user stay on matching protected screens', () => {
    assert.equal(decideAuthRedirect('/dashboard', 'customer', 'customer'), null);
    assert.equal(decideAuthRedirect('/order/placed', 'customer', 'customer'), null);
    assert.equal(decideAuthRedirect('/courier', 'courier', 'courier'), null);
    assert.equal(decideAuthRedirect('/admin/kyc', 'admin', 'admin'), null);
  });

  it('sends a customer visiting /courier/... to /courier-login instead of /dashboard', () => {
    assert.equal(decideAuthRedirect('/courier', 'customer', 'courier'), '/courier-login');
    assert.equal(decideAuthRedirect('/courier/orders/abc', 'customer', 'courier'), '/courier-login');
    assert.equal(decideAuthRedirect('/courier/radar', 'customer', 'courier'), '/courier-login');
    assert.equal(decideAuthRedirect('/admin', 'courier', 'admin'), '/courier');
    assert.equal(decideAuthRedirect('/admin', 'customer', 'admin'), '/dashboard');
  });

  it('lets admins operate the sender and courier panels with existing redirect rules', () => {
    assert.equal(decideAuthRedirect('/dashboard', 'admin', 'customer'), null);
    assert.equal(decideAuthRedirect('/order', 'admin', 'customer'), null);
    assert.equal(decideAuthRedirect('/courier', 'admin', 'courier'), null);
    assert.equal(decideAuthRedirect('/courier/radar', 'admin', 'courier'), null);
    assert.equal(decideAuthRedirect('/login', 'admin', undefined), '/dashboard');
    assert.equal(decideAuthRedirect('/courier-login', 'admin', undefined), '/courier');
  });

  it('never creates a redirect loop for any role and route combination', () => {
    const roles: Array<string | null> = [null, 'customer', 'courier', 'admin', 'unknown'];
    const paths = [
      '/',
      '/login',
      '/login/',
      '/courier-login',
      '/courier-login/',
      '/dashboard',
      '/order',
      '/order/details',
      '/customer/orders',
      '/customer/wallet',
      '/courier',
      '/courier/',
      '/courier/orders',
      '/courier/orders/123',
      '/courier/radar',
      '/admin',
      '/admin/kyc',
    ];
    for (const role of roles) {
      for (const path of paths) {
        const dest = decideAuthRedirect(path, role, requiredRoleForPath(path));
        if (dest !== null) {
          const second = decideAuthRedirect(dest, role, requiredRoleForPath(dest));
          assert.equal(second, null, `loop detected: role=${role} ${path} -> ${dest} -> ${second}`);
        }
      }
    }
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

describe('loginReturnQuery', () => {
  it('remembers the page a guest or other-side user was sent away from', () => {
    assert.equal(loginReturnQuery('/courier-login', '/courier/orders/abc', ''), '?next=%2Fcourier%2Forders%2Fabc');
    assert.equal(loginReturnQuery('/login', '/admin/orders', '?q=1&page=2'), '?next=%2Fadmin%2Forders%3Fq%3D1%26page%3D2');
    assert.equal(
      new URLSearchParams(loginReturnQuery('/login', '/admin/orders', '?q=a%20b')).get('next'),
      '/admin/orders?q=a%20b',
    );
  });

  it('drops the router\'s own parameter', () => {
    assert.equal(loginReturnQuery('/courier-login', '/courier', '?_rsc=1x2y'), '?next=%2Fcourier');
  });

  it('adds nothing when not sending to a sign-in page', () => {
    assert.equal(loginReturnQuery('/dashboard', '/', ''), '');
    assert.equal(loginReturnQuery('/courier', '/admin', ''), '');
  });

  it('only ever returns a same-site, non-login path', () => {
    for (const path of [
      '//evil.example',
      '/\\evil.example',
      'https://evil.example',
      '',
      '/login',
      '/login/',
      '/courier-login',
      '/courier-login/',
      '/',
      '/courier\r\nSet-Cookie: a=b',
    ]) {
      assert.equal(loginReturnQuery('/login', path, ''), '', path);
      assert.equal(loginReturnQuery('/courier-login', path, ''), '', path);
    }
    assert.equal(loginReturnQuery('/courier-login', '/courier', '?a=\n1'), '');
  });
});

describe('resolvePostLoginPath', () => {
  it('ignores courier and admin paths for a customer and falls back to sender home', () => {
    assert.equal(resolvePostLoginPath('/courier', 'customer', '/dashboard'), '/dashboard');
    assert.equal(resolvePostLoginPath('/courier/orders', 'customer', '/dashboard'), '/dashboard');
    assert.equal(resolvePostLoginPath('/courier/radar?tab=1', 'customer', '/dashboard'), '/dashboard');
    assert.equal(resolvePostLoginPath('/admin', 'customer', '/dashboard'), '/dashboard');
    assert.equal(resolvePostLoginPath('/admin/orders?page=2', 'customer', '/dashboard'), '/dashboard');
  });

  it('keeps sender and public paths for a customer', () => {
    assert.equal(resolvePostLoginPath('/customer/orders', 'customer', '/dashboard'), '/customer/orders');
    assert.equal(resolvePostLoginPath('/order/track/abc?chat=1', 'customer', '/dashboard'), '/order/track/abc?chat=1');
    assert.equal(resolvePostLoginPath('/dashboard', 'customer', '/dashboard'), '/dashboard');
  });

  it('keeps courier paths for a courier and ignores admin paths', () => {
    assert.equal(resolvePostLoginPath('/courier', 'courier', '/courier'), '/courier');
    assert.equal(resolvePostLoginPath('/courier/orders/123', 'courier', '/courier'), '/courier/orders/123');
    assert.equal(resolvePostLoginPath('/admin', 'courier', '/courier'), '/courier');
    assert.equal(resolvePostLoginPath('/admin/kyc', 'courier', '/courier'), '/courier');
  });

  it('allows admins to open every panel', () => {
    assert.equal(resolvePostLoginPath('/admin/orders?q=1', 'admin', '/dashboard'), '/admin/orders?q=1');
    assert.equal(resolvePostLoginPath('/courier/orders', 'admin', '/dashboard'), '/courier/orders');
    assert.equal(resolvePostLoginPath('/courier/orders', 'admin', '/courier'), '/courier/orders');
    assert.equal(resolvePostLoginPath('/customer/orders', 'admin', '/courier'), '/customer/orders');
  });

  it('falls back to home when next is absent, unsafe, a sign-in page, or role is unknown on a protected path', () => {
    for (const bad of [
      null,
      undefined,
      '',
      '//evil.example',
      '/\\evil.example',
      'https://evil.example',
      '/login',
      '/login/',
      '/login?next=%2Fdashboard',
      '/courier-login',
      '/courier-login/',
      '/courier-login?next=%2Fcourier',
      '/courier\r\nSet-Cookie: a=b',
    ]) {
      assert.equal(resolvePostLoginPath(bad, 'admin', '/dashboard'), '/dashboard', String(bad));
    }
    assert.equal(resolvePostLoginPath('/courier/orders', null, '/dashboard'), '/dashboard');
    assert.equal(resolvePostLoginPath('/admin', undefined, '/courier'), '/courier');
  });
});
