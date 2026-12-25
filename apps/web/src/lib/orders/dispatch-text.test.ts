import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DISPATCH_OFFERED, DISPATCH_OPEN, DISPATCH_SEARCHING, dispatchFirstLine } from './dispatch-text.ts';

describe('dispatchFirstLine', () => {
  it('searching without an offer', () => {
    assert.equal(dispatchFirstLine({ phase: 'searching', offered: false }), DISPATCH_SEARCHING);
    assert.equal(dispatchFirstLine({ phase: 'searching' }), DISPATCH_SEARCHING);
  });

  it('offered while searching', () => {
    assert.equal(dispatchFirstLine({ phase: 'searching', offered: true }), DISPATCH_OFFERED);
  });

  it('open to everyone', () => {
    assert.equal(dispatchFirstLine({ phase: 'open', offered: false }), DISPATCH_OPEN);
  });

  it('null without dispatch data or for other phases', () => {
    assert.equal(dispatchFirstLine(null), null);
    assert.equal(dispatchFirstLine(undefined), null);
    assert.equal(dispatchFirstLine({ phase: 'done' }), null);
  });

  it('uses the agreed Persian lines', () => {
    assert.equal(DISPATCH_SEARCHING, 'مناسب‌ترین سفیر نزدیک را پیدا می‌کنیم.');
    assert.equal(DISPATCH_OFFERED, 'سفارش به یک سفیر نزدیک پیشنهاد شد. منتظر جواب او هستیم.');
    assert.equal(DISPATCH_OPEN, 'سفارش برای همهٔ سفیرهای نزدیک باز است.');
  });
});
