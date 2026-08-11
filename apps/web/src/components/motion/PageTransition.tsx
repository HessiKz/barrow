'use client';

import { useRef, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { planTransition } from '@/lib/motion/routes';
import { buildTweens } from '@/lib/motion/transitions';
import {
  consumePendingTransition,
  getLastPath,
  setLastPath,
} from '@/lib/motion/pending';

gsap.registerPlugin(useGSAP);

type PageTransitionProps = {
  children: ReactNode;
  className?: string;
};

/**
 * Remount-friendly enter animation for App Router templates.
 * Exit is played by MotionProvider before navigation; pending plan
 * is consumed here so enter matches the planned direction.
 */
export function PageTransition({ children, className }: PageTransitionProps) {
  const pathname = usePathname();
  const stageRef = useRef<HTMLDivElement>(null);
  const prevPathRef = useRef(pathname);
  const firstPaintRef = useRef(true);

  useGSAP(
    () => {
      const el = stageRef.current;
      if (!el) return;

      const pending = consumePendingTransition(pathname);
      const isFirstPaint = firstPaintRef.current;
      firstPaintRef.current = false;
      const lastPath = getLastPath();

      // Cold load / refresh: no prior client path — show immediately.
      if (isFirstPaint && !pending && (!lastPath || lastPath === pathname)) {
        gsap.set(el, { autoAlpha: 1, x: 0, y: 0, scale: 1, clearProps: 'transform' });
        prevPathRef.current = pathname;
        setLastPath(pathname);
        return;
      }

      const from = pending?.from ?? lastPath ?? prevPathRef.current;
      const plan = pending?.plan ?? planTransition(from, pathname);
      prevPathRef.current = pathname;
      setLastPath(pathname);

      const tweens = buildTweens(plan);
      gsap.killTweensOf(el);
      gsap.fromTo(el, tweens.enterFrom, {
        ...tweens.enter.vars,
        duration: tweens.enter.duration,
        ease: tweens.enter.ease,
        overwrite: 'auto',
      });
    },
    { dependencies: [pathname], scope: stageRef, revertOnUpdate: false },
  );

  return (
    <div
      ref={stageRef}
      data-page-transition-stage
      className={className}
      style={{ minHeight: '100%', willChange: 'transform, opacity' }}
    >
      {children}
    </div>
  );
}
