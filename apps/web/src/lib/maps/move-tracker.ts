/**
 * Tracks interactive map movement across user drags, inertia, resize(), and
 * programmatic camera flights (easeTo / fitBounds).
 *
 * MapLibre and Leaflet both stop a running drag or flight synchronously inside
 * easeTo/fitBounds/setView and emit `moveend` immediately. Stopping explicitly
 * first lets us distinguish an interrupted movement from the new flight that
 * replaces it, so `flight` is never cleared prematurely and no stale midway
 * center is emitted.
 */

export type Point = { lat: number; lng: number };

export type MoveTrackerOptions = {
  interactive: boolean;
  onStart: () => void;
  onEnd: (lat: number, lng: number) => void;
  getCenter: () => Point;
  isMoving?: () => boolean;
};

export type ProgrammaticMove = {
  /** False for pure zoom-button changes that must never lift the pin. */
  movesCenter: boolean;
  duration: number;
  stop: () => void;
  run: () => void;
};

export function createMoveTracker({ interactive, onStart, onEnd, getCenter, isMoving }: MoveTrackerOptions) {
  let resizing = false;
  let flight = false;
  let activeMove = false;
  let replacing = false;
  let startedThisCall = false;
  let endedThisCall = false;

  const emitEnd = () => {
    const c = getCenter();
    onEnd(c.lat, c.lng);
  };

  return {
    resize(fn: () => void) {
      resizing = true;
      try {
        fn();
      } finally {
        resizing = false;
      }
    },

    onMoveStart(isUser: boolean) {
      if (!interactive || resizing || replacing) return;
      if (!isUser && !flight) return;
      startedThisCall = true;
      if (!activeMove) {
        activeMove = true;
        onStart();
      }
    },

    onMoveEnd(isUser: boolean) {
      if (!interactive || resizing || replacing) return;
      const wasActive = activeMove;
      const wasFlight = flight;
      activeMove = false;
      flight = false;
      endedThisCall = true;
      if (!wasActive && !isUser && !wasFlight) return;
      emitEnd();
    },

    runProgrammatic({ movesCenter, duration, stop, run }: ProgrammaticMove) {
      if (!interactive) {
        run();
        return;
      }

      if (!movesCenter) {
        // Finish any prior drag/flight cleanly before a zoom-only move so the pin drops.
        stop();
        flight = false;
        if (activeMove) {
          activeMove = false;
          emitEnd();
        }
        run();
        return;
      }

      if (duration <= 0) {
        // Instant jump (e.g. prefers-reduced-motion): suppress midway stop events and report the landed point.
        replacing = true;
        try {
          stop();
          run();
        } finally {
          replacing = false;
        }
        flight = false;
        activeMove = false;
        emitEnd();
        return;
      }

      // Animated center-moving flight: stop any running movement first without dropping the pin
      // or reporting a stale midway point, then arm `flight` for the replacement movement.
      replacing = true;
      try {
        stop();
      } finally {
        replacing = false;
      }

      flight = true;
      startedThisCall = false;
      endedThisCall = false;
      run();

      // If the renderer treated the call as a no-op (no events fired and nothing moving),
      // clear `flight` and settle any movement we interrupted so the pin never sticks lifted.
      if (!startedThisCall && !endedThisCall && !(isMoving?.() ?? false)) {
        flight = false;
        if (activeMove) {
          activeMove = false;
          emitEnd();
        }
      }
    },
  };
}
