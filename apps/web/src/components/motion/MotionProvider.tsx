'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import gsap from 'gsap';
import {
  isNavSwitch,
  normalizePath,
  planTransition,
  type TransitionPlan,
} from '@/lib/motion/routes';
import { prefersReducedMotion } from '@/lib/motion/transitions';
import { setPendingTransition } from '@/lib/motion/pending';

type NavigateOptions = {
  replace?: boolean;
  scroll?: boolean;
};

type MotionContextValue = {
  navigate: (href: string, options?: NavigateOptions) => Promise<void>;
  isTransitioning: () => boolean;
};

type Vars = Record<string, string | number | boolean>;

const MotionContext = createContext<MotionContextValue | null>(null);

function isModifiedClick(event: MouseEvent) {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;
}

function resolveHref(anchor: HTMLAnchorElement): string | null {
  if (anchor.target && anchor.target !== '_self') return null;
  if (anchor.hasAttribute('download')) return null;
  if (anchor.dataset.noTransition === 'true') return null;

  const hrefAttr = anchor.getAttribute('href');
  if (!hrefAttr || hrefAttr.startsWith('#')) return null;
  if (hrefAttr.startsWith('mailto:') || hrefAttr.startsWith('tel:')) return null;

  let url: URL;
  try {
    url = new URL(anchor.href, window.location.origin);
  } catch {
    return null;
  }
  if (url.origin !== window.location.origin) return null;
  if (url.pathname.startsWith('/api/')) return null;

  return `${url.pathname}${url.search}${url.hash}`;
}

function waitForPath(toPath: string, fromPath: string, timeoutMs = 4000): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const tick = () => {
      if (settled) return;
      const now = normalizePath(window.location.pathname);
      // A middleware redirect lands on a different path than the link.
      // Treat that as arrived so the cover veil cannot sit on a blank page.
      if (now === toPath || now !== fromPath) {
        finish();
        return;
      }
      requestAnimationFrame(tick);
    };
    window.setTimeout(finish, timeoutMs);
    requestAnimationFrame(tick);
  });
}

function coverVeil(plan: TransitionPlan): { from: Vars; to: Vars } {
  if (prefersReducedMotion()) {
    return {
      from: { autoAlpha: 0 },
      to: { autoAlpha: 1, duration: 0.12, ease: 'none' },
    };
  }
  const rtl = document.documentElement.getAttribute('dir') === 'rtl';
  const forward = plan.direction >= 0;
  const fromX = (rtl ? 1 : -1) * (forward ? 36 : -36);
  return {
    from: { autoAlpha: 0, x: fromX, scale: 1.03 },
    to: { autoAlpha: 1, x: 0, scale: 1, duration: 0.34, ease: 'power2.inOut' },
  };
}

function revealVeil(plan: TransitionPlan): Vars {
  if (prefersReducedMotion()) {
    return { autoAlpha: 0, duration: 0.12, ease: 'none' };
  }
  const rtl = document.documentElement.getAttribute('dir') === 'rtl';
  const forward = plan.direction >= 0;
  const outX = (rtl ? 1 : -1) * (forward ? -24 : 24);
  return {
    autoAlpha: 0,
    x: outX,
    scale: 0.985,
    duration: 0.42,
    ease: 'power3.out',
  };
}

export function MotionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  const busyRef = useRef(false);
  const veilRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    const veil = veilRef.current;
    if (!veil) return;
    gsap.set(veil, { autoAlpha: 0, x: 0, scale: 1 });
  }, []);

  const navigate = useCallback(
    async (href: string, options?: NavigateOptions) => {
      let to = href;
      try {
        if (!href.startsWith('/')) {
          const u = new URL(href, window.location.origin);
          to = `${u.pathname}${u.search}${u.hash}`;
        }
      } catch {
        to = href;
      }

      const toPath = normalizePath(to.split('?')[0] || to);
      const fromPath = normalizePath(pathnameRef.current);

      if (toPath === fromPath && !(to.includes('?') || to.includes('#'))) {
        return;
      }
      if (busyRef.current) return;
      busyRef.current = true;

      const plan = planTransition(fromPath, toPath);
      setPendingTransition({ from: fromPath, to: toPath, plan, at: Date.now() });

      const veil = veilRef.current;
      // Bottom-nav / shell tab hops: no veil fade — content slides instead.
      const useVeil = !isNavSwitch(plan);

      try {
        if (veil && useVeil) {
          const { from, to: toVars } = coverVeil(plan);
          veil.dataset.active = 'true';
          await new Promise<void>((resolve) => {
            gsap.fromTo(veil, from, {
              ...toVars,
              overwrite: true,
              onComplete: () => resolve(),
            });
          });
        }

        const nav = options?.replace ? router.replace.bind(router) : router.push.bind(router);
        nav(to, { scroll: options?.scroll ?? true });
        await waitForPath(toPath, fromPath);
        await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

        if (veil && useVeil) {
          await new Promise<void>((resolve) => {
            gsap.to(veil, {
              ...revealVeil(plan),
              overwrite: true,
              onComplete: () => {
                gsap.set(veil, { autoAlpha: 0, x: 0, scale: 1, clearProps: 'transform' });
                veil.dataset.active = 'false';
                resolve();
              },
            });
          });
        }
      } finally {
        busyRef.current = false;
        const stuck = veilRef.current;
        if (stuck?.dataset.active === 'true') {
          gsap.killTweensOf(stuck);
          gsap.set(stuck, { autoAlpha: 0, x: 0, scale: 1, clearProps: 'transform' });
          stuck.dataset.active = 'false';
        }
      }
    },
    [router],
  );

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (isModifiedClick(event) || event.defaultPrevented) return;
      const target = event.target as Element | null;
      // Ignore clicks inside theme modal — user must finish that first.
      if (target?.closest?.('.theme-picker-backdrop')) return;

      const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor?.href) return;

      const href = resolveHref(anchor);
      if (!href) return;
      if (busyRef.current) return;

      const nextPath = normalizePath(href.split('?')[0] || href);
      const currPath = normalizePath(pathnameRef.current);
      if (nextPath === currPath && !href.includes('?')) return;

      event.preventDefault();
      event.stopPropagation();
      void navigate(href);
    };

    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [navigate]);

  const value = useMemo<MotionContextValue>(
    () => ({
      navigate,
      isTransitioning: () => busyRef.current,
    }),
    [navigate],
  );

  return (
    <MotionContext.Provider value={value}>
      {children}
      <div
        ref={veilRef}
        data-page-transition-veil
        data-active="false"
        aria-hidden="true"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 9999,
          pointerEvents: 'none',
          opacity: 0,
          background:
            'linear-gradient(165deg, var(--cream-50) 0%, var(--cream-100) 48%, color-mix(in srgb, var(--accent-600) 14%, var(--cream-50)) 100%)',
          // will-change only while animating — set in cover/reveal tweens via gsap
        }}
      />
    </MotionContext.Provider>
  );
}

export function useMotion(): MotionContextValue {
  const ctx = useContext(MotionContext);
  if (!ctx) {
    throw new Error('useMotion must be used within MotionProvider');
  }
  return ctx;
}

export function useMotionOptional(): MotionContextValue | null {
  return useContext(MotionContext);
}
