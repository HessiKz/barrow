'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { CheckIcon } from '@/components/icons/v2';
import { cn } from '@/lib/utils';

export type HoldButtonProps = {
  label: string;
  /** Announced to screen readers while holding; the visible label stays. */
  holdingLabel?: string;
  doneLabel?: string;
  holdMs?: number;
  disabled?: boolean;
  onConfirm: () => void;
  tone?: 'primary' | 'danger';
  className?: string;
};

/**
 * Press and hold to confirm, so a pocket tap does nothing: the sky slab grows
 * across the button. Space or Enter held down works the same. It is disabled
 * until the page is interactive, so a first hold is never silently lost. To
 * allow a retry after a failed request, remount it with a new `key`.
 */
export function HoldButton({
  label,
  holdingLabel = 'همان‌طور نگه دارید…',
  doneLabel = 'تأیید شد',
  holdMs = 1500,
  disabled = false,
  onConfirm,
  tone = 'primary',
  className,
}: HoldButtonProps) {
  const [state, setState] = useState<'idle' | 'holding' | 'done'>('idle');
  // False in the server HTML. `plain`: no @property, so the clip itself is animated.
  const [ready, setReady] = useState<false | 'property' | 'plain'>(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    setReady(typeof CSS !== 'undefined' && 'registerProperty' in CSS ? 'property' : 'plain');
    return () => window.clearTimeout(timer.current ?? undefined);
  }, []);

  const cancel = () => {
    if (timer.current === null) return;
    window.clearTimeout(timer.current);
    timer.current = null;
    setState('idle');
  };

  const begin = () => {
    if (disabled || state !== 'idle' || timer.current !== null) return;
    setState('holding');
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setState('done');
      navigator.vibrate?.(30);
      onConfirm();
    }, holdMs);
  };

  const isKey = (e: KeyboardEvent) => e.key === ' ' || e.key === 'Enter';
  const text = state === 'done' ? doneLabel : label;

  return (
    <button
      type="button"
      className={cn('ui-hold', `ui-hold--${tone}`, `is-${state}`, ready === 'plain' && 'is-plain', className)}
      style={{ ['--hold' as string]: `${holdMs}ms` }}
      disabled={!ready || disabled || state === 'done'}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        begin();
      }}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onKeyDown={(e) => {
        if (!isKey(e)) return;
        e.preventDefault();
        if (!e.repeat) begin();
      }}
      onKeyUp={(e) => isKey(e) && cancel()}
      onBlur={cancel}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className="ui-hold-label">{text}</span>
      <span className="ui-hold-slab" aria-hidden="true">
        {text}
        <CheckIcon size={24} />
      </span>
      <span className="sr-only">. برای تأیید نگه دارید</span>
      <span className="sr-only" role="status">
        {state === 'holding' ? holdingLabel : state === 'done' ? doneLabel : ''}
      </span>
    </button>
  );
}
