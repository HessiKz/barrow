'use client';

import { useEffect, useRef, type CSSProperties } from 'react';
import { TierIcon, type TierVisual, type VehicleTone } from '@/components/icons/TierIcon';
import { cn } from '@/lib/utils';

export type { VehicleTone };
export type VehicleState = 'idle' | 'selected' | 'moving';

/**
 * A courier vehicle. Wheels turn and the walker steps in "moving" and
 * "selected"; animation stops while off screen.
 */
export function VehicleIcon({
  tier,
  size = 48,
  variant = 'illustration',
  state = 'idle',
  tone,
  load,
  rollIn,
  title,
  transitionName,
  className,
}: {
  tier: TierVisual | string;
  size?: number;
  variant?: 'illustration' | 'glyph';
  state?: VehicleState;
  /** white (default), sky, night or mono. */
  tone?: VehicleTone;
  /** false draws the empty vehicle. */
  load?: boolean;
  /** Rolls in from the right once when it appears (hero vehicles). */
  rollIn?: boolean;
  /** Accessible name; omit when a text label sits next to it. */
  title?: string;
  /** view-transition-name, to carry the icon between pages. Unique per page. */
  transitionName?: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || (state === 'idle' && !rollIn) || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      el.dataset.anim = entry.isIntersecting ? 'running' : 'paused';
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [state, rollIn]);

  return (
    <span
      ref={ref}
      className={cn('ui-vehicle', rollIn && 'is-rolling-in', className)}
      data-state={state}
      style={{ viewTransitionName: transitionName } as CSSProperties}
    >
      <TierIcon tier={tier as TierVisual} size={size} variant={variant} tone={tone} load={load} title={title} />
    </span>
  );
}
