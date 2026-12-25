'use client';

import { useEffect, useRef, useState } from 'react';
import { formatPersianNumber } from '@barrow/types';
import { prefersReducedMotion } from '@/lib/motion/animate';
import { cn } from '@/lib/utils';

/** Persian digits with ٬ between thousands. Same string as formatToman in @barrow/types. */
export function formatNumber(value: number): string {
  return formatPersianNumber(value);
}

/**
 * Rolls from the previous value to the new one once, when it changes.
 * The final text is laid out invisibly in the same grid cell, so the width is
 * already the final width while it runs and nothing next to it moves.
 */
export function AnimatedNumber({
  value,
  format = formatNumber,
  duration = 500,
  start: initial,
}: {
  value: number;
  format?: (value: number) => string;
  duration?: number;
  /** Roll from here on mount (success screen). */
  start?: number;
}) {
  const [shown, setShown] = useState(initial ?? value);
  const from = useRef(initial ?? value);

  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    if (prefersReducedMotion() || document.hidden) {
      from.current = value;
      setShown(value);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      // The first frame can carry a time from before t0.
      const p = Math.min(1, Math.max(0, (now - t0) / duration));
      const current = start + (value - start) * (1 - (1 - p) ** 3);
      from.current = current;
      setShown(current);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);

  const finalText = format(value);
  return (
    <span className="ui-animnum">
      <span className="ui-animnum-size" aria-hidden="true">
        {finalText}
      </span>
      <span className="ui-animnum-live" aria-hidden="true">
        {format(shown)}
      </span>
      <span className="sr-only">{finalText}</span>
    </span>
  );
}

/**
 * An amount in toman. `due` marks money still to be paid (peach). `xl` (44/900) is for offers, balance and success.
 * `null`/`undefined` shows a dash.
 */
export function Money({
  amount,
  size = 'md',
  due,
  signed,
  animate,
  className,
}: {
  amount: number | null | undefined;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  due?: boolean;
  /** Show + or − for wallet movements. */
  signed?: boolean;
  /** true rolls on change; 'in' also rolls up once on appearing. */
  animate?: boolean | 'in';
  className?: string;
}) {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return <span className={cn('ui-money', `ui-money--${size}`, className)}>—</span>;
  }
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '−' : signed && amount > 0 ? '+' : '';
  return (
    <span className={cn('ui-money', `ui-money--${size}`, due && 'is-due', className)}>
      <bdi dir="ltr">
        {sign}
        {animate ? <AnimatedNumber value={abs} start={animate === 'in' ? 0 : undefined} /> : formatNumber(abs)}
      </bdi>{' '}
      <small className="ui-money-unit">تومان</small>
    </span>
  );
}
