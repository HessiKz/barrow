'use client';

import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import gsap from 'gsap';
import { normalizePath, planTransition } from '@/lib/motion/routes';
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
 * Leaflet (and similar map libs) break when an ancestor keeps a CSS
 * transform / will-change compositing layer — tiles vanish after fitBounds.
 */
function isMapHeavyPath(path: string): boolean {
  const p = normalizePath(path);
  return (
    p === '/order' ||
    p.startsWith('/order/track') ||
    p.startsWith('/order/dispute') ||
    p.startsWith('/admin/map') ||
    p.startsWith('/courier/radar') ||
    /^\/courier\/orders\/[^/]+/.test(p)
  );
}

function resetStage(el: HTMLElement) {
  gsap.killTweensOf(el);
  gsap.set(el, {
    autoAlpha: 1,
    x: 0,
    y: 0,
    scale: 1,
    clearProps: 'transform,opacity,visibility',
  });
  el.style.willChange = 'auto';
  // Notify map instances under this stage to invalidateSize/redraw.
  window.dispatchEvent(new CustomEvent('barrow:stage-settled'));
}

/**
 * Page enter/exit stage. Cold loads snap visible; client navigations animate
 * in. Map routes never keep ancestor transforms (Leaflet tile bug).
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

    // Never leave will-change/transform on map pages — even soft slides break tiles.
    if (coldLoad || isMapHeavyPath(pathname)) {
      resetStage(el);
      return;
    }

    const from = pending?.from ?? lastPath ?? pathname;
    const plan = pending?.plan ?? planTransition(from, pathname);
    const tweens = buildTweens(plan);

    el.style.willChange = 'transform, opacity';
    gsap.fromTo(el, tweens.enterFrom, {
      ...tweens.enter.vars,
      duration: tweens.enter.duration,
      ease: tweens.enter.ease,
      overwrite: true,
      immediateRender: true,
      onComplete: () => resetStage(el),
    });
  }, [pathname]);

  // Failsafe: never leave the stage stuck invisible / transformed.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const id = window.setTimeout(() => {
      const opacity = Number.parseFloat(getComputedStyle(el).opacity || '1');
      const transformed = getComputedStyle(el).transform !== 'none';
      if (opacity < 0.05 || transformed || el.style.willChange.includes('transform')) {
        resetStage(el);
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
        // Do NOT set will-change here; it creates a permanent compositing
        // layer that breaks Leaflet tiles after fitBounds.
        opacity: 1,
      }}
    >
      {children}
    </div>
  );
}
