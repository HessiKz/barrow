import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sessionRoleForLogin, shouldPromoteSession } from './session-role.ts';

describe('sessionRoleForLogin', () => {
  it('keeps admin when the courier form is used', () => {
    assert.equal(sessionRoleForLogin('courier', 'admin'), 'admin');
  });

  it('keeps a courier login as courier', () => {
    assert.equal(sessionRoleForLogin('courier', 'courier'), 'courier');
  });
});

describe('shouldPromoteSession', () => {
  it('promotes a courier cookie when the account is admin', () => {
    assert.equal(shouldPromoteSession('courier', 'admin'), true);
    assert.equal(shouldPromoteSession('admin', 'admin'), false);
    assert.equal(shouldPromoteSession('courier', 'courier'), false);
  });
});
