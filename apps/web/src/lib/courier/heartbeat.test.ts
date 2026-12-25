import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { HEARTBEAT_MS, shouldSendFix } from './heartbeat.ts';

const here = { lat: 35.7, lng: 51.39 };
const near = { lat: 35.70005, lng: 51.39 }; // about 6 m
const far = { lat: 35.701, lng: 51.39 }; // about 110 m

describe('shouldSendFix', () => {
  it('sends the first fix', () => {
    assert.equal(shouldSendFix(null, here, 0, false), true);
  });

  it('holds back jitter and rapid updates', () => {
    assert.equal(shouldSendFix({ ...here, at: 0 }, far, 2_000, true), false);
    assert.equal(shouldSendFix({ ...here, at: 0 }, near, 30_000, true), false);
  });

  it('sends real movement, sooner on a trip', () => {
    assert.equal(shouldSendFix({ ...here, at: 0 }, far, 9_000, true), true);
    assert.equal(shouldSendFix({ ...here, at: 0 }, far, 9_000, false), false);
    assert.equal(shouldSendFix({ ...here, at: 0 }, far, 21_000, false), true);
  });

  it('keeps presence alive while standing still', () => {
    assert.equal(shouldSendFix({ ...here, at: 0 }, here, HEARTBEAT_MS, false), true);
  });
});
