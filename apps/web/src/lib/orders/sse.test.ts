import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { classifyStreamStatus, createSseParser, parseLocationEvent, reconnectDelay } from './sse.ts';

function collect() {
  const events: string[] = [];
  return { events, parse: createSseParser((d) => events.push(d)) };
}

describe('createSseParser', () => {
  it('emits one event per blank-line separated block and ignores comments', () => {
    const { events, parse } = collect();
    parse('data: {"event":"connected"}\n\n: waiting\n\ndata: {"lat":1,"lng":2}\n\n');
    assert.deepEqual(events, ['{"event":"connected"}', '{"lat":1,"lng":2}']);
  });

  it('joins split chunks and multi-line data', () => {
    const { events, parse } = collect();
    parse('data: {"lat":');
    parse('35.7,"lng":51.4}\r\n');
    parse('\r\n');
    parse('data: a\ndata: b\n\n');
    assert.deepEqual(events, ['{"lat":35.7,"lng":51.4}', 'a\nb']);
  });
});

describe('classifyStreamStatus', () => {
  it('maps the codes the page must handle', () => {
    assert.equal(classifyStreamStatus(200), 'stream');
    assert.equal(classifyStreamStatus(204), 'finished');
    assert.equal(classifyStreamStatus(401), 'unauthorized');
    assert.equal(classifyStreamStatus(403), 'forbidden');
    assert.equal(classifyStreamStatus(429), 'rate_limited');
    assert.equal(classifyStreamStatus(502), 'retry');
  });
});

describe('reconnectDelay', () => {
  it('grows and then stops at the cap', () => {
    assert.equal(reconnectDelay(0), 1000);
    assert.equal(reconnectDelay(1), 2000);
    assert.equal(reconnectDelay(2), 4000);
    assert.equal(reconnectDelay(20), 30_000);
  });

  it('waits longer after rate limiting', () => {
    assert.equal(reconnectDelay(0, 'rate_limited'), 30_000);
    assert.equal(reconnectDelay(1, 'rate_limited'), 60_000);
    assert.equal(reconnectDelay(9, 'rate_limited'), 120_000);
  });
});

describe('parseLocationEvent', () => {
  it('reads location and end events', () => {
    assert.deepEqual(parseLocationEvent('{"lat":35.6,"lng":51.3,"courierId":"x"}'), { type: 'location', lat: 35.6, lng: 51.3 });
    assert.deepEqual(parseLocationEvent('{"event":"end","status":"delivered"}'), { type: 'end', status: 'delivered' });
  });

  it('ignores connected events and bad data', () => {
    assert.equal(parseLocationEvent('{"event":"connected"}'), null);
    assert.equal(parseLocationEvent('not json'), null);
    assert.equal(parseLocationEvent('{"lat":"1","lng":2}'), null);
  });
});
