import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  isChatClosed,
  isFinishedOrder,
  isVehicleMoving,
  matchesFilter,
  parseOrderFilter,
  progressFraction,
  progressIndex,
} from './status.ts';

describe('order filters', () => {
  it('groups statuses into active, done and cancelled', () => {
    assert.equal(matchesFilter('in_transit', 'active'), true);
    assert.equal(matchesFilter('weight_dispute_pending', 'active'), true);
    assert.equal(matchesFilter('delivered', 'done'), true);
    assert.equal(matchesFilter('closed', 'done'), true);
    assert.equal(matchesFilter('cancelled', 'cancelled'), true);
    assert.equal(matchesFilter('cancelled', 'active'), false);
    assert.equal(matchesFilter('placed', 'done'), false);
    assert.equal(matchesFilter('placed', 'all'), true);
  });

  it('falls back to all for unknown filter values', () => {
    assert.equal(parseOrderFilter('active'), 'active');
    assert.equal(parseOrderFilter('bogus'), 'all');
    assert.equal(parseOrderFilter(null), 'all');
  });
});

describe('progress', () => {
  it('maps statuses to stages, dispute counts as pickup', () => {
    assert.equal(progressIndex('placed'), 0);
    assert.equal(progressIndex('matched'), 1);
    assert.equal(progressIndex('weight_dispute_pending'), 2);
    assert.equal(progressIndex('picked_up'), 2);
    assert.equal(progressIndex('in_transit'), 3);
    assert.equal(progressIndex('delivered'), 4);
    assert.equal(progressIndex('unknown-value'), 0);
  });

  it('gives a fraction from 0 to 1', () => {
    assert.equal(progressFraction('placed'), 0);
    assert.equal(progressFraction('delivered'), 1);
  });

  it('only moves the vehicle while carrying', () => {
    assert.equal(isVehicleMoving('picked_up'), true);
    assert.equal(isVehicleMoving('in_transit'), true);
    assert.equal(isVehicleMoving('matched'), false);
  });
});

describe('finished and chat state', () => {
  it('treats delivered as finished but keeps chat open for it', () => {
    assert.equal(isFinishedOrder('delivered'), true);
    assert.equal(isFinishedOrder('cancelled'), true);
    assert.equal(isFinishedOrder('in_transit'), false);
    assert.equal(isChatClosed('delivered'), false);
    assert.equal(isChatClosed('cancelled'), true);
    assert.equal(isChatClosed('paid'), true);
    assert.equal(isChatClosed('matched'), false);
  });
});
