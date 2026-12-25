import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  INITIAL_FLOW,
  RING_C,
  acceptOutcome,
  faDigits,
  isLastFive,
  leftMs,
  offerLeadText,
  offerPollMs,
  reduceOffer,
  ringArc,
  secondsLeft,
  type CourierOffer,
  type OfferFlow,
} from './offer.ts';

function offer(id: string, remainingMs = 30_000): CourierOffer {
  return {
    id,
    order: { id: `o-${id}`, tier: 'four_wheel', status: 'placed', originAddress: 'a', originLat: 0, originLng: 0, destinationAddress: 'b', destLat: 0, destLng: 0, declaredWeightKg: 3, createdAt: '' },
    etaSec: 240,
    etaSource: 'estimate',
    distanceM: 250,
    onMyWay: false,
    offeredAt: '',
    expiresAt: '',
    remainingMs,
    totalMs: 30_000,
  };
}

describe('polling', () => {
  it('asks every 3 s in mode on, every 60 s otherwise', () => {
    assert.equal(offerPollMs('on'), 3000);
    assert.equal(offerPollMs('shadow'), 60000);
    assert.equal(offerPollMs('off'), 60000);
    assert.equal(offerPollMs(undefined), 60000);
  });
});

describe('countdown', () => {
  it('counts from the answer on the monotonic clock', () => {
    assert.equal(leftMs(30_000, 1_000, 1_000), 30_000);
    assert.equal(leftMs(30_000, 1_000, 11_000), 20_000);
    assert.equal(leftMs(30_000, 1_000, 40_000), 0);
  });

  it('never goes negative and ignores a clock that moved backwards', () => {
    assert.equal(leftMs(5_000, 10_000, 9_000), 5_000);
    assert.equal(leftMs(-400, 0, 0), 0);
  });

  it('shows whole seconds rounded up', () => {
    assert.equal(secondsLeft(22_000), 22);
    assert.equal(secondsLeft(21_001), 22);
    assert.equal(secondsLeft(1), 1);
    assert.equal(secondsLeft(0), 0);
  });

  it('marks the last five seconds', () => {
    assert.equal(isLastFive(6), false);
    assert.equal(isLastFive(5), true);
    assert.equal(isLastFive(1), true);
    assert.equal(isLastFive(0), false);
  });

  it('matches the mockup ring: 22 of 30 s gives 155.7 of the arc', () => {
    assert.ok(Math.abs(ringArc(22_000, 30_000) - 155.7) < 0.2);
    assert.ok(Math.abs(ringArc(30_000, 30_000) - RING_C * 0.889) < 0.01);
    assert.equal(ringArc(0, 30_000), 0);
    assert.equal(ringArc(5, 0), 0);
  });
});

describe('texts', () => {
  it('lead text rounds minutes up and says on the way', () => {
    assert.equal(offerLeadText(240, false), 'حدود ۴ دقیقه تا مبدأ');
    assert.equal(offerLeadText(721, true), 'حدود ۱۳ دقیقه تا مبدأ، هم‌مسیر مقصد شما');
    assert.equal(offerLeadText(10, false), 'حدود ۱ دقیقه تا مبدأ');
    assert.equal(offerLeadText(0, false), 'حدود ۱ دقیقه تا مبدأ');
  });

  it('uses Persian digits', () => {
    assert.equal(faDigits(1234567), '۱۲۳۴۵۶۷');
  });
});

describe('accept outcome', () => {
  it('final answers close the screen', () => {
    assert.deepEqual(acceptOutcome({ status: 409, code: 'offer_expired' }), { kind: 'close', reason: 'expired' });
    assert.deepEqual(acceptOutcome({ status: 409, code: 'offer_cancelled' }), { kind: 'close', reason: 'cancelled' });
    assert.deepEqual(acceptOutcome({ status: 409, code: 'courier_busy' }), { kind: 'close', reason: 'busy' });
    assert.deepEqual(acceptOutcome({ status: 409, code: 'tier_mismatch' }), { kind: 'close', reason: 'tier' });
    assert.deepEqual(acceptOutcome({ status: 404 }), { kind: 'close', reason: 'gone' });
  });

  it('network and server errors keep the screen', () => {
    assert.equal(acceptOutcome({ status: 0 }).kind, 'retry');
    assert.equal(acceptOutcome({ status: 500 }).kind, 'retry');
    assert.equal(acceptOutcome({ status: 503 }).kind, 'retry');
    assert.equal(acceptOutcome({ status: 409 }).kind, 'retry');
  });
});

describe('offer flow', () => {
  function run(events: Parameters<typeof reduceOffer>[1][], from: OfferFlow = INITIAL_FLOW): OfferFlow {
    return events.reduce(reduceOffer, from);
  }

  it('shows the first offer and ignores stale answers for handled ones', () => {
    const a = offer('a');
    let s = run([{ type: 'gate', open: true }, { type: 'poll', offer: a }]);
    assert.equal(s.shown?.id, 'a');
    s = run([{ type: 'close', reason: 'refused' }, { type: 'leaveDone' }, { type: 'poll', offer: a }], s);
    assert.equal(s.shown, null);
    assert.deepEqual(s.handled, ['a']);
  });

  it('a second offer comes straight after the first', () => {
    const a = offer('a');
    const b = offer('b');
    let s = run([{ type: 'poll', offer: a }]);
    s = run([{ type: 'close', reason: 'refused' }, { type: 'poll', offer: b }], s);
    assert.equal(s.leaving, true);
    s = run([{ type: 'leaveDone' }], s);
    assert.equal(s.shown?.id, 'b');
    assert.equal(s.last?.reason, 'refused');
    // Replaced on the server before the refusal left: the first one is cancelled.
    const replaced = run([{ type: 'poll', offer: a }, { type: 'poll', offer: b }]);
    assert.equal(replaced.last?.reason, 'cancelled');
    assert.equal(run([{ type: 'leaveDone' }], replaced).shown?.id, 'b');
  });

  it('a new answer for the same offer replaces the object (fresh time)', () => {
    const a = offer('a', 30_000);
    const fresh = offer('a', 12_000);
    const s = run([{ type: 'poll', offer: a }, { type: 'poll', offer: fresh }]);
    assert.equal(s.shown?.remainingMs, 12_000);
  });

  it('cancelled on the server closes the screen with a reason', () => {
    const s = run([{ type: 'poll', offer: offer('a') }, { type: 'poll', offer: null }]);
    assert.equal(s.leaving, true);
    assert.equal(s.last?.reason, 'cancelled');
  });

  it('an accept in flight keeps the screen when the offer disappears', () => {
    let s = run([{ type: 'poll', offer: offer('a') }, { type: 'accept' }, { type: 'poll', offer: null }]);
    assert.equal(s.shown?.id, 'a');
    assert.equal(s.busy, true);
    assert.equal(s.leaving, false);
    s = run([{ type: 'close', reason: 'accepted' }], s);
    assert.equal(s.last?.reason, 'accepted');
  });

  it('a second accept while one is in flight is not started again', () => {
    const s = run([{ type: 'poll', offer: offer('a') }, { type: 'accept' }, { type: 'accept' }]);
    assert.equal(s.busy, true);
  });

  it('a failed accept keeps the screen with a notice and allows another try', () => {
    const s = run([{ type: 'poll', offer: offer('a') }, { type: 'accept' }, { type: 'acceptFailed', notice: 'x' }]);
    assert.equal(s.shown?.id, 'a');
    assert.equal(s.busy, false);
    assert.equal(s.notice, 'x');
    assert.equal(run([{ type: 'accept' }], s).busy, true);
  });

  it('time over closes the screen and it is not shown again', () => {
    let s = run([{ type: 'poll', offer: offer('a') }, { type: 'close', reason: 'expired' }]);
    assert.equal(s.last?.reason, 'expired');
    s = run([{ type: 'leaveDone' }, { type: 'poll', offer: offer('a') }], s);
    assert.equal(s.shown, null);
  });

  it('a close while already leaving does nothing', () => {
    const s = run([{ type: 'poll', offer: offer('a') }, { type: 'close', reason: 'refused' }]);
    assert.equal(run([{ type: 'close', reason: 'expired' }], s).last?.reason, 'refused');
  });

  it('going offline or on an order removes the screen at once, unless an accept is in flight', () => {
    const s = run([{ type: 'poll', offer: offer('a') }]);
    assert.equal(run([{ type: 'gate', open: false }], s).shown, null);
    const busy = run([{ type: 'accept' }], s);
    assert.equal(run([{ type: 'gate', open: false }], busy).shown?.id, 'a');
  });

  it('an empty answer shows nothing', () => {
    assert.equal(run([{ type: 'poll', offer: null }]).shown, null);
  });
});
