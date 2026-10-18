import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { tehranWeekStartKey, tripInPeriod } from './earnings.ts';

describe('courier earnings window', () => {
  it('starts the Tehran week on Saturday', () => {
    // Sunday 18 Oct 2026 06:30 UTC is Sunday afternoon in Tehran.
    const sunday = new Date('2026-10-18T06:30:00Z');
    assert.equal(tehranWeekStartKey(sunday), '2026-10-17');
  });

  it('keeps a Saturday delivery inside this week and drops last week', () => {
    const now = new Date('2026-10-18T06:30:00Z');
    assert.equal(tripInPeriod({ id: 'a', deliveredAt: '2026-10-17T10:00:00Z', earn: 1000 }, 'week', now), true);
    assert.equal(tripInPeriod({ id: 'b', deliveredAt: '2026-10-16T08:00:00Z', earn: 1000 }, 'week', now), false);
    assert.equal(tripInPeriod({ id: 'c', deliveredAt: '2026-10-18T05:00:00Z', earn: 1000 }, 'today', now), true);
  });
});
