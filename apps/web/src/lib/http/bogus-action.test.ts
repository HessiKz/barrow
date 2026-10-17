import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isBogusServerAction } from './bogus-action.ts';

describe('isBogusServerAction', () => {
  it('flags scanner posts that carry a next-action id', () => {
    assert.equal(isBogusServerAction('POST', 'x'), true);
    assert.equal(isBogusServerAction('POST', 'y'), true);
  });

  it('leaves normal requests alone', () => {
    assert.equal(isBogusServerAction('POST', null), false);
    assert.equal(isBogusServerAction('POST', ''), false);
    assert.equal(isBogusServerAction('GET', 'x'), false);
  });
});
