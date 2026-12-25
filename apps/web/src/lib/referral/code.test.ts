import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { normalizeReferralCode } from './code.ts';

describe('normalizeReferralCode', () => {
  it('uppercases and strips junk', () => {
    assert.equal(normalizeReferralCode('  ab-12cd  '), 'AB12CD');
    assert.equal(normalizeReferralCode('۱۲۳abc'), '123ABC');
    assert.equal(normalizeReferralCode('!!'), '');
  });
});
