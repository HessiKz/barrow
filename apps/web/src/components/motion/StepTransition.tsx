'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';
import gsap from 'gsap';
import { buildStepTweens } from '@/lib/motion/transitions';

type StepTransitionProps = {
  stepKey: string;
  /** 1 = forward (e.g. phone → otp), -1 = back */
  direction?: 1 | -1;
  children: ReactNode;
  className?: string;
};

/**
 * Animates in-page step swaps (auth phone ↔ OTP) with GSAP.
 */
export function StepTransition({
  stepKey,
  direction = 1,
  children,
  className,
}: StepTransitionProps) {
  const ref = useRef<HTMLDivElement>(null);
  const prevKey = useRef<string | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    gsap.killTweensOf(el);

    if (prevKey.current === null) {
      prevKey.current = stepKey;
      gsap.set(el, { autoAlpha: 1, x: 0, clearProps: 'transform' });
      return;
    }

    if (prevKey.current === stepKey) return;
    prevKey.current = stepKey;

    const tweens = buildStepTweens(direction);
    gsap.fromTo(el, tweens.enterFrom, {
      ...tweens.enter.vars,
      duration: tweens.enter.duration,
      ease: tweens.enter.ease,
      overwrite: true,
      immediateRender: true,
    });
  }, [stepKey, direction]);

  return (
    <div
      ref={ref}
      className={className}
      style={{ width: '100%', willChange: 'transform, opacity' }}
      data-step-transition={stepKey}
    >
      {children}
    </div>
  );
}
