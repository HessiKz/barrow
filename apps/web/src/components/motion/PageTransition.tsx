'use client';

import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import gsap from 'gsap';
import { planTransition } from '@/lib/motion/routes';
import { buildTweens } from '@/lib/motion/transitions';
import {
  clearClientNavigationFlag,
  consumePendingTransition,
  getLastPath,
  setLastPath,
  wasClientNavigation,
} from '@/lib/motion/pending';
import { registerStage } from '@/lib/motion/stage-registry';

type PageTransitionProps = {
  children: ReactNode;
  className?: string;
};

/**
 * Page enter/exit stage. Starts invisible so the first paint never flashes
 * unstyled content; cold loads snap visible, client navigations animate in.
 */
export function PageTransition({ children, className }: PageTransitionProps) {
  const pathname = usePathname();
  const stageRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    return registerStage(el);
  }, []);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const pending = consumePendingTransition(pathname);
    const lastPath = getLastPath();
    const clientNav = Boolean(pending) || wasClientNavigation();
    const coldLoad = !clientNav;

    setLastPath(pathname);
    clearClientNavigationFlag();
    gsap.killTweensOf(el);

    if (coldLoad) {
      gsap.set(el, { autoAlpha: 1, x: 0, y: 0, scale: 1, clearProps: 'transform' });
      return;
    }

    const from = pending?.from ?? lastPath ?? pathname;
    const plan = pending?.plan ?? planTransition(from, pathname);
    const tweens = buildTweens(plan);

    gsap.fromTo(el, tweens.enterFrom, {
      ...tweens.enter.vars,
      duration: tweens.enter.duration,
      ease: tweens.enter.ease,
      overwrite: true,
      immediateRender: true,
    });
  }, [pathname]);

  // Failsafe: never leave the stage stuck invisible.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const id = window.setTimeout(() => {
      const opacity = Number.parseFloat(getComputedStyle(el).opacity || '1');
      if (opacity < 0.05) {
        gsap.set(el, { autoAlpha: 1, x: 0, y: 0, scale: 1, clearProps: 'transform' });
      }
    }, 700);
    return () => window.clearTimeout(id);
  }, [pathname]);

  return (
    <div
      ref={stageRef}
      data-page-transition-stage
      className={className}
      style={{
        minHeight: '100%',
        // Visible by default — the veil covers route changes.
        // Enter tweens still run when a client navigation is pending.
        opacity: 1,
        willChange: 'transform, opacity',
      }}
    >
      {children}
    </div>
  );
}
