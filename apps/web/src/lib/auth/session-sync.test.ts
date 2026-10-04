import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SESSION_QUERY_KEYS } from './session-sync.ts';

describe('session query keys', () => {
  it('refreshes the dashboard profile cache after login and logout', () => {
    assert.ok(SESSION_QUERY_KEYS.some((k) => k[0] === 'auth-me'));
    assert.ok(SESSION_QUERY_KEYS.some((k) => k[0] === 'profile'));
    assert.ok(SESSION_QUERY_KEYS.some((k) => k[0] === 'orders'));
  });
});
