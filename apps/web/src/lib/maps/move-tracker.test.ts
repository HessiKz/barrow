// Run: node --experimental-strip-types --test src/lib/maps/move-tracker.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMoveTracker, type Point } from './move-tracker.ts';

/** Simulates MapLibre/Leaflet synchronous stop() -> moveend before easeTo/fitBounds. */
function makeFakeMap(initial: Point) {
  let center = { ...initial };
  let moving = false;
  let userMoving = false;
  let onFinish: (() => void) | null = null;
  const log: Array<string> = [];

  const tracker = createMoveTracker({
    interactive: true,
    getCenter: () => center,
    isMoving: () => moving,
    onStart: () => log.push('start'),
    onEnd: (lat, lng) => log.push(`end:${lat.toFixed(4)},${lng.toFixed(4)}`),
  });

  const stop = () => {
    if (!moving) return;
    const wasUser = userMoving;
    moving = false;
    userMoving = false;
    onFinish = null;
    tracker.onMoveEnd(wasUser);
  };

  const startDrag = (midway: Point) => {
    stop();
    moving = true;
    userMoving = true;
    center = { ...midway };
    tracker.onMoveStart(true);
  };

  const endDrag = (final: Point) => {
    center = { ...final };
    moving = false;
    userMoving = false;
    tracker.onMoveEnd(true);
  };

  const easeTo = (target: Point | null, duration: number, opts?: { noop?: boolean; sync?: boolean }) => {
    const movesCenter = Boolean(target);
    tracker.runProgrammatic({
      movesCenter,
      duration,
      stop,
      run: () => {
        // Simulates MapLibre/Leaflet calling stop() internally as well.
        stop();
        if (opts?.noop) return;
        if (duration <= 0 || opts?.sync) {
          if (target) center = { ...target };
          tracker.onMoveStart(false);
          tracker.onMoveEnd(false);
          return;
        }
        moving = true;
        userMoving = false;
        tracker.onMoveStart(false);
        onFinish = () => {
          if (target) center = { ...target };
          moving = false;
          onFinish = null;
          tracker.onMoveEnd(false);
        };
      },
    });
  };

  const finishAsync = () => onFinish?.();

  return { log, tracker, startDrag, endDrag, easeTo, finishAsync, setCenter: (p: Point) => (center = { ...p }) };
}

test('interrupted easeTo flight keeps pin lifted and reports only the final destination', () => {
  const m = makeFakeMap({ lat: 35.68, lng: 51.38 });
  m.easeTo({ lat: 35.70, lng: 51.40 }, 450);
  assert.deepEqual(m.log, ['start']);

  // Mid-flight at an intermediate coordinate, a second easeTo replaces the first.
  m.setCenter({ lat: 35.69, lng: 51.39 });
  m.easeTo({ lat: 35.75, lng: 51.42 }, 450);
  assert.deepEqual(m.log, ['start']);

  m.finishAsync();
  assert.deepEqual(m.log, ['start', 'end:35.7500,51.4200']);
});

test('easeTo / fitBounds interrupting a user drag does not emit stale drag center or lose new flight', () => {
  const m = makeFakeMap({ lat: 35.68, lng: 51.38 });
  m.startDrag({ lat: 35.695, lng: 51.395 });
  assert.deepEqual(m.log, ['start']);

  m.easeTo({ lat: 35.76, lng: 51.41 }, 600);
  assert.deepEqual(m.log, ['start']);

  m.finishAsync();
  assert.deepEqual(m.log, ['start', 'end:35.7600,51.4100']);
});

test('user drag interrupting an easeTo flight reports final drag position', () => {
  const m = makeFakeMap({ lat: 35.68, lng: 51.38 });
  m.easeTo({ lat: 35.76, lng: 51.41 }, 600);
  assert.deepEqual(m.log, ['start']);

  m.setCenter({ lat: 35.71, lng: 51.39 });
  m.startDrag({ lat: 35.71, lng: 51.39 });
  m.endDrag({ lat: 35.72, lng: 51.40 });
  assert.deepEqual(m.log, ['start', 'end:35.7100,51.3900', 'start', 'end:35.7200,51.4000']);
});

test('zoom-only easeTo never lifts the pin, and settles an interrupted drag cleanly', () => {
  const m = makeFakeMap({ lat: 35.68, lng: 51.38 });
  m.easeTo(null, 220);
  m.finishAsync();
  assert.deepEqual(m.log, []);

  m.startDrag({ lat: 35.69, lng: 51.39 });
  m.easeTo(null, 220);
  m.finishAsync();
  assert.deepEqual(m.log, ['start', 'end:35.6900,51.3900']);
});

test('duration 0 (prefers-reduced-motion) reports final point without lifting pin and settles interrupted flight', () => {
  const m = makeFakeMap({ lat: 35.68, lng: 51.38 });
  m.easeTo({ lat: 35.74, lng: 51.41 }, 0);
  assert.deepEqual(m.log, ['end:35.7400,51.4100']);

  m.easeTo({ lat: 35.75, lng: 51.42 }, 450);
  m.setCenter({ lat: 35.745, lng: 51.415 });
  m.easeTo({ lat: 35.77, lng: 51.43 }, 0);
  assert.deepEqual(m.log, ['end:35.7400,51.4100', 'start', 'end:35.7700,51.4300']);
});

test('no-op flight after interrupting an active move settles instead of sticking lifted', () => {
  const m = makeFakeMap({ lat: 35.68, lng: 51.38 });
  m.startDrag({ lat: 35.69, lng: 51.39 });
  m.easeTo({ lat: 35.69, lng: 51.39 }, 450, { noop: true });
  assert.deepEqual(m.log, ['start', 'end:35.6900,51.3900']);
});

test('synchronous completion (e.g. Leaflet _resetView on long jump) lifts and settles cleanly', () => {
  const m = makeFakeMap({ lat: 35.68, lng: 51.38 });
  m.easeTo({ lat: 35.78, lng: 51.45 }, 700, { sync: true });
  assert.deepEqual(m.log, ['start', 'end:35.7800,51.4500']);
});

test('resize never emits moveStart or moveEnd', () => {
  const m = makeFakeMap({ lat: 35.68, lng: 51.38 });
  m.tracker.resize(() => {
    m.tracker.onMoveStart(true);
    m.tracker.onMoveEnd(true);
  });
  assert.deepEqual(m.log, []);
});
