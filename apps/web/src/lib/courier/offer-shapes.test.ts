// The answers in __fixtures__ were recorded from the Go API in mode `on` with
// synthetic staging data. Record them again when an answer changes.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import answers from './__fixtures__/dispatch-answers.json' with { type: 'json' };
import { acceptOutcome, offerFromResponse, offerLeadText, offerPollMs, type OfferResponse } from './offer.ts';
import { DISPATCH_OFFERED, DISPATCH_OPEN, dispatchFirstLine } from '../orders/dispatch-text.ts';

const OFFER_FIELDS = {
  id: 'string',
  order: 'object',
  etaSec: 'number',
  etaSource: 'string',
  distanceM: 'number',
  onMyWay: 'boolean',
  offeredAt: 'string',
  expiresAt: 'string',
  remainingMs: 'number',
  totalMs: 'number',
};

/** The order fields the offer screen reads. */
const ORDER_FIELDS = {
  id: 'string',
  tier: 'string',
  status: 'string',
  originAddress: 'string',
  originLat: 'number',
  originLng: 'number',
  destinationAddress: 'string',
  destLat: 'number',
  destLng: 'number',
  declaredWeightKg: 'number',
  walkingDistanceM: 'number',
  quotedPrice: 'number',
  paymentStatus: 'string',
  paidBy: 'string',
  createdAt: 'string',
  pickupDistanceM: 'number',
};

const types = (value: object, fields: Record<string, string>) =>
  Object.fromEntries(Object.keys(fields).map((k) => [k, typeof (value as Record<string, unknown>)[k]]));

describe('recorded offer answers', () => {
  it('an offer has exactly the fields of CourierOffer', () => {
    const offer = offerFromResponse(answers.offer.body as unknown as OfferResponse);
    assert.ok(offer);
    assert.deepEqual(Object.keys(offer).sort(), Object.keys(OFFER_FIELDS).sort());
    assert.deepEqual(types(offer, OFFER_FIELDS), OFFER_FIELDS);
    assert.deepEqual(types(offer.order, ORDER_FIELDS), ORDER_FIELDS);
    assert.ok(['road', 'estimate'].includes(offer.etaSource));
    assert.equal(offer.order.recipientPhone, undefined);
    assert.match(offerLeadText(offer.etaSec, offer.onMyWay), /تا مبدأ/);
  });

  it('no offer, with the mode that sets the polling rate', () => {
    for (const [answer, mode, ms] of [
      [answers.offerNone, 'on', 3_000],
      [answers.offerOff, 'off', 60_000],
    ] as const) {
      assert.equal(offerFromResponse(answer.body as unknown as OfferResponse), null);
      assert.equal(answer.body.mode, mode);
      assert.equal(offerPollMs(answer.body.mode as OfferResponse['mode']), ms);
    }
  });

  it('accept, decline and release', () => {
    assert.deepEqual(Object.keys(answers.accept.body).sort(), ['orderId', 'status']);
    assert.deepEqual(answers.decline.body, { status: 'declined' });
    assert.deepEqual(answers.release.body, { status: 'placed', released: true });
  });

  it('refused accepts close the screen for the right reason', () => {
    for (const [answer, reason] of [
      [answers.acceptExpired, 'expired'],
      [answers.acceptCancelled, 'cancelled'],
      [answers.acceptUnknown, 'gone'],
    ] as const) {
      const code = (answer.body as { code?: string }).code;
      assert.deepEqual(acceptOutcome({ status: answer.status, code }), { kind: 'close', reason });
    }
  });
});

describe('recorded sender answers', () => {
  it('the dispatch field gives the first line', () => {
    assert.equal(dispatchFirstLine(answers.senderOffered.body.dispatch), DISPATCH_OFFERED);
    assert.equal(dispatchFirstLine(answers.senderSearching.body.dispatch), DISPATCH_OPEN);
    assert.equal(dispatchFirstLine(answers.senderList.body[0]!.dispatch), DISPATCH_OFFERED);
  });
});
