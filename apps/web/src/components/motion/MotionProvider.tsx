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
import { useGSAP } from '@gsap/react';
import { normalizePath, planTransition } from '@/lib/motion/routes';
import { buildTweens, STAGE_SELECTOR } from '@/lib/motion/transitions';
import { setPendingTransition } from '@/lib/motion/pending';

gsap.registerPlugin(useGSAP);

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
    const stage = document.querySelector(STAGE_SELECTOR) as HTMLElement | null;
    const plan = planTransition(from, to);
    setPendingTransition({ from, to, plan, at: Date.now() });

    if (!stage) return;

    const tweens = buildTweens(plan);
    await new Promise<void>((resolve) => {
      gsap.to(stage, {
        ...tweens.exit.vars,
        duration: tweens.exit.duration,
        ease: tweens.exit.ease,
        overwrite: 'auto',
        onComplete: () => resolve(),
      });
    });
  }, []);

  const navigate = useCallback(
    async (href: string, options?: NavigateOptions) => {
      const to = href.startsWith('/') ? href : new URL(href, window.location.origin).pathname;
      const from = `${pathnameRef.current}${window.location.search}`;
      const toPath = normalizePath(to.split('?')[0] || to);
      const fromPath = normalizePath(from.split('?')[0] || from);

      if (toPath === fromPath && (to.split('?')[1] || '') === (from.split('?')[1] || '')) {
        return;
      }
      if (busyRef.current) return;

      busyRef.current = true;
      try {
        await runExit(fromPath, toPath);
        const nav = options?.replace ? router.replace : router.push;
        nav(to, { scroll: options?.scroll ?? true });
      } finally {
        // Release after a tick so the destination enter can start
        window.setTimeout(() => {
          busyRef.current = false;
        }, 80);
      }
    },
    [router, runExit],
  );

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (isModifiedClick(event) || event.defaultPrevented) return;
      const target = event.target as Element | null;
      const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor || !anchor.href) return;

      const href = resolveHref(anchor);
      if (!href) return;

      const nextPath = normalizePath(href.split('?')[0] || href);
      const currPath = normalizePath(pathnameRef.current);
      if (nextPath === currPath && !href.includes('?')) return;

      event.preventDefault();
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
