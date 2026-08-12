'use client';

import { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(useGSAP);

const STATUSES = ['placed', 'matched', 'picked_up', 'in_transit', 'delivered'] as const;
const LABELS = ['ثبت', 'تخصیص', 'دریافت', 'مسیر', 'تحویل'] as const;

export function orderStepIndex(status: string): number {
  if (status === 'weight_dispute_pending') return 2;
  const idx = STATUSES.indexOf(status as (typeof STATUSES)[number]);
  return idx < 0 ? 0 : idx;
}

type OrderProgressProps = {
  status: string;
  className?: string;
};

export function OrderProgress({ status, className }: OrderProgressProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const stepIdx = orderStepIndex(status);
  const last = LABELS.length - 1;
  const progress = last === 0 ? 0 : Math.min(1, Math.max(0, stepIdx / last));

  useGSAP(
    () => {
      if (!fillRef.current) return;
      gsap.to(fillRef.current, {
        scaleX: progress,
        duration: 0.85,
        ease: 'power2.out',
        overwrite: 'auto',
      });
    },
    { scope: rootRef, dependencies: [progress] },
  );

  return (
    <div ref={rootRef} className={`bx-order-progress${className ? ` ${className}` : ''}`} dir="rtl">
      <div className="bx-order-progress-rail" aria-hidden="true">
        <div ref={fillRef} className="bx-order-progress-fill" />
      </div>

      <ol className="bx-order-progress-steps">
        {LABELS.map((label, i) => {
          const done = stepIdx > i;
          const current = stepIdx === i;
          const state = done ? 'is-done' : current ? 'is-current' : 'is-todo';
          return (
            <li key={label} className={`bx-order-progress-step ${state}`}>
              <span className="bx-order-progress-node" aria-hidden="true">
                {done ? (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12l5 5L20 7" />
                  </svg>
                ) : (
                  <span className="bx-order-progress-dot" />
                )}
              </span>
              <span className="bx-order-progress-label">{label}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export default OrderProgress;
