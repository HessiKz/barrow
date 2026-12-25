import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { COARSE_GEO_OPTS, requestPosition, shouldRetryCoarse, statusFromError } from './location.ts';

type Pending = {
  opts: PositionOptions;
  ok: (pos: { coords: { latitude: number; longitude: number } }) => void;
  fail: (err: { code: number; message: string }) => void;
};

const realNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
let pending: Pending[] = [];

/** Replaces navigator with one whose getCurrentPosition only records the calls. */
function fakeGeolocation() {
  pending = [];
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      geolocation: {
        getCurrentPosition: (ok: Pending['ok'], fail: Pending['fail'], opts: PositionOptions) => {
          pending.push({ ok, fail, opts });
        },
      },
    },
  });
}

afterEach(() => {
  if (realNavigator) Object.defineProperty(globalThis, 'navigator', realNavigator);
  else delete (globalThis as { navigator?: unknown }).navigator;
});

const geoError = (code: number) => ({ code, message: `code ${code}` });

describe('statusFromError', () => {
  it('only code 1 is a denial', () => {
    fakeGeolocation();
    assert.equal(statusFromError(geoError(1)), 'denied');
  });

  it('position unavailable (2) and timeout (3) ask again instead of saying denied', () => {
    fakeGeolocation();
    assert.equal(statusFromError(geoError(2)), 'unavailable');
    assert.equal(statusFromError(geoError(3)), 'unavailable');
  });

  it('unknown errors stay denied, as before', () => {
    fakeGeolocation();
    assert.equal(statusFromError(geoError(7)), 'denied');
    assert.equal(statusFromError(new Error('boom')), 'denied');
  });

  it('no geolocation at all is unavailable', () => {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
    assert.equal(statusFromError(geoError(1)), 'unavailable');
  });
});

describe('shouldRetryCoarse', () => {
  it('retries only codes 2 and 3, never a denial', () => {
    assert.equal(shouldRetryCoarse(geoError(2)), true);
    assert.equal(shouldRetryCoarse(geoError(3)), true);
    assert.equal(shouldRetryCoarse(geoError(1)), false);
    assert.equal(shouldRetryCoarse(undefined), false);
  });
});

describe('requestPosition', () => {
  it('resolves with the first high-accuracy fix', async () => {
    fakeGeolocation();
    const result = requestPosition();
    assert.equal(pending.length, 1);
    assert.equal(pending[0].opts.enableHighAccuracy, true);
    pending[0].ok({ coords: { latitude: 35.7, longitude: 51.4 } });
    assert.deepEqual(await result, { lat: 35.7, lng: 51.4 });
    assert.equal(pending.length, 1);
  });

  it('after a timeout (3) tries once more with the coarse options', async () => {
    fakeGeolocation();
    const result = requestPosition();
    pending[0].fail(geoError(3));
    assert.equal(pending.length, 2);
    assert.deepEqual(pending[1].opts, COARSE_GEO_OPTS);
    assert.deepEqual(pending[1].opts, { enableHighAccuracy: false, timeout: 10_000, maximumAge: 120_000 });
    pending[1].ok({ coords: { latitude: 35.6, longitude: 51.3 } });
    assert.deepEqual(await result, { lat: 35.6, lng: 51.3 });
  });

  it('after position unavailable (2) the coarse retry can still fail, and that error is what rejects', async () => {
    fakeGeolocation();
    const result = requestPosition();
    pending[0].fail(geoError(2));
    assert.equal(pending.length, 2);
    pending[1].fail(geoError(2));
    await assert.rejects(result, (err: { code: number }) => err.code === 2);
    assert.equal(pending.length, 2);
  });

  it('a denial (1) is never retried', async () => {
    fakeGeolocation();
    const result = requestPosition();
    pending[0].fail(geoError(1));
    assert.equal(pending.length, 1);
    await assert.rejects(result, (err: { code: number }) => err.code === 1);
  });
});
