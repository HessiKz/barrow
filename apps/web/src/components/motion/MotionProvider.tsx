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
import { normalizePath, planTransition } from '@/lib/motion/routes';
import { buildTweens } from '@/lib/motion/transitions';
import { setPendingTransition } from '@/lib/motion/pending';
import { getActiveStage } from '@/lib/motion/stage-registry';

type NavigateOptions = {
  replace?: boolean;
  scroll?: boolean;
};

type MotionContextValue = {
  navigate: (href: string, options?: NavigateOptions) => Promise<void>;
  isTransitioning: () => boolean;
};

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

export function MotionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  const busyRef = useRef(false);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  const runExit = useCallback(async (from: string, to: string) => {
    const stage = getActiveStage();
    const plan = planTransition(from, to);
    setPendingTransition({ from, to, plan, at: Date.now() });

    if (!stage) return;

    const tweens = buildTweens(plan);
    await new Promise<void>((resolve) => {
      gsap.killTweensOf(stage);
      gsap.to(stage, {
        ...tweens.exit.vars,
        duration: tweens.exit.duration,
        ease: tweens.exit.ease,
        overwrite: true,
        onComplete: () => resolve(),
      });
    });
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
      try {
        await runExit(fromPath, toPath);
        const nav = options?.replace ? router.replace.bind(router) : router.push.bind(router);
        nav(to, { scroll: options?.scroll ?? true });
      } finally {
        window.setTimeout(() => {
          busyRef.current = false;
        }, 120);
      }
    },
    [router, runExit],
  );

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (isModifiedClick(event) || event.defaultPrevented) return;
      const target = event.target as Element | null;
      const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor?.href) return;

      const href = resolveHref(anchor);
      if (!href) return;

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

  return <MotionContext.Provider value={value}>{children}</MotionContext.Provider>;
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
