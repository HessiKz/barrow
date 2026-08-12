'use client';

import { useRef, useState } from 'react';

type HoldConfirmButtonProps = {
  label: string;
  holdingLabel?: string;
  doneLabel?: string;
  holdMs?: number;
  disabled?: boolean;
  onConfirm: () => void;
  className?: string;
};

/** Press-and-hold primary action — avoids accidental taps. */
export function HoldConfirmButton({
  label,
  holdingLabel = 'همان‌طور نگه دار…',
  doneLabel = 'تأیید شد',
  holdMs = 2000,
  disabled = false,
  onConfirm,
  className,
}: HoldConfirmButtonProps) {
  const [progress, setProgress] = useState(0);
  const [done, setDone] = useState(false);
  const startRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const confirmedRef = useRef(false);

  const clear = () => {
    if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    startRef.current = null;
  };

  const cancel = () => {
    if (confirmedRef.current) return;
    clear();
    setProgress(0);
  };

  const tick = (now: number) => {
    if (startRef.current == null) return;
    const p = Math.min(1, (now - startRef.current) / holdMs);
    setProgress(p);
    if (p >= 1) {
      confirmedRef.current = true;
      clear();
      setDone(true);
      setProgress(1);
      onConfirm();
      return;
    }
    rafRef.current = requestAnimationFrame(tick);
  };

  const begin = () => {
    if (disabled || confirmedRef.current) return;
    clear();
    startRef.current = performance.now();
    rafRef.current = requestAnimationFrame(tick);
  };

  const text = done ? doneLabel : progress > 0.02 ? holdingLabel : label;
  const armed = done || progress > 0.12;

  return (
    <button
      type="button"
      className={`bx-hold-btn${armed ? ' is-armed' : ''}${className ? ` ${className}` : ''}`}
      disabled={disabled || done}
      aria-label={label}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        begin();
      }}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onPointerLeave={cancel}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className="bx-hold-btn-fill" style={{ transform: `scaleX(${progress})` }} aria-hidden="true" />
      <span className="bx-hold-btn-label">{text}</span>
    </button>
  );
}

export default HoldConfirmButton;
