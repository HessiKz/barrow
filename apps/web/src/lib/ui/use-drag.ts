'use client';

import { useRef, type PointerEvent } from 'react';

/**
 * Vertical drag for a sheet handle. dy is positive downwards; velocity is px/ms.
 * Spread the result on the drag surface and give it `touch-action: none`.
 */
export function useVerticalDrag(handlers: {
  onStart?: () => void;
  onMove: (dy: number) => void;
  onEnd: (dy: number, velocity: number) => void;
}) {
  const drag = useRef<{ y: number; lastY: number; lastT: number; v: number } | null>(null);

  const finish = (event: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    handlers.onEnd(event.clientY - d.y, event.type === 'pointercancel' ? 0 : d.v);
  };

  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      // Buttons inside the header stay buttons.
      const control = (event.target as Element).closest('button,a,input');
      if (control && control !== event.currentTarget) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { y: event.clientY, lastY: event.clientY, lastT: event.timeStamp, v: 0 };
      handlers.onStart?.();
    },
    onPointerMove(event: PointerEvent) {
      const d = drag.current;
      if (!d) return;
      const dt = event.timeStamp - d.lastT;
      if (dt > 0) d.v = (event.clientY - d.lastY) / dt;
      d.lastY = event.clientY;
      d.lastT = event.timeStamp;
      handlers.onMove(event.clientY - d.y);
    },
    onPointerUp: finish,
    onPointerCancel: finish,
  };
}
