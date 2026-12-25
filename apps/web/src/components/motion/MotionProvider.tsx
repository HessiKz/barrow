'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { navDirection, normalizePath, type NavDirection } from '@/lib/motion/routes';
import { prefersReducedMotion } from '@/lib/motion/animate';
import './MotionProvider.css';

type NavigateOptions = { replace?: boolean; scroll?: boolean };

type MotionContextValue = {
  navigate: (href: string, options?: NavigateOptions) => Promise<void>;
  isTransitioning: () => boolean;
};

const MotionContext = createContext<MotionContextValue | null>(null);

/**
 * The longest the old screen may stay frozen while the next route arrives. A route
 * that takes longer gets no view transition (it would only animate the old page
 * against itself); the new page plays the CSS enter when it mounts instead.
 */
const MAX_HOLD_MS = 350;
/** If the browser has not even asked for the new page by then, navigate without it. */
const CALLBACK_DEADLINE_MS = MAX_HOLD_MS + 150;

type Transition = {
  finished: Promise<void>;
  ready?: Promise<void>;
  updateCallbackDone?: Promise<void>;
  skipTransition: () => void;
};

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => Promise<void>) => Transition;
};

const ignore = () => undefined;

/** Read by PageTransition: how the page that is mounting now should enter. */
let pendingEnter: NavDirection | null = null;
let pendingEnterTimer: number | null = null;

function setPendingEnter(direction: NavDirection | null) {
  pendingEnter = direction;
  if (typeof window === 'undefined') return;
  if (pendingEnterTimer !== null) {
    window.clearTimeout(pendingEnterTimer);
    pendingEnterTimer = null;
  }
  if (direction) {
    // Expire if the server bounced back to the same pathname without mounting a new route.
    // Long enough for a slow phone network: a page that takes seconds still gets its enter.
    pendingEnterTimer = window.setTimeout(() => {
      pendingEnter = null;
      pendingEnterTimer = null;
    }, 10_000);
  }
}

export function takePendingEnter(): NavDirection | null {
  // Read only: React may render the arriving page more than once. The pathname effect
  // below clears it once the page is there.
  return pendingEnter;
}

function resolveHref(anchor: HTMLAnchorElement): string | null {
  if (anchor.target && anchor.target !== '_self') return null;
  if (anchor.hasAttribute('download') || anchor.dataset.noTransition === 'true') return null;
  const attr = anchor.getAttribute('href');
  if (!attr || attr.startsWith('#')) return null;
  const url = new URL(anchor.href, window.location.origin);
  if (url.origin !== window.location.origin || url.pathname.startsWith('/api/')) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

export function MotionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  const arrivedRef = useRef<(() => void) | null>(null);
  const activeRef = useRef<Transition | null>(null);
  // The newest thing the person asked for. An older navigation that has not started
  // yet must not override a later tap or the back button.
  const intentRef = useRef(0);

  useEffect(() => {
    pathRef.current = pathname;
    arrivedRef.current?.();
    arrivedRef.current = null;
    // Keep the direction only long enough for the new page to mount.
    const id = window.setTimeout(() => {
      setPendingEnter(null);
    }, 50);
    return () => window.clearTimeout(id);
  }, [pathname]);

  const navigate = useCallback(
    async (href: string, options?: NavigateOptions) => {
      const url = new URL(href, window.location.origin);
      const to = `${url.pathname}${url.search}${url.hash}`;
      const toPath = normalizePath(url.pathname);
      const fromPath = normalizePath(pathRef.current);
      const intent = ++intentRef.current;
      const superseded = () => intent !== intentRef.current;
      let gone = false;
      const go = () => {
        if (gone || superseded()) return;
        gone = true;
        const nav = options?.replace ? router.replace : router.push;
        nav(to, { scroll: options?.scroll ?? true });
      };

      // Query or hash change on the same page: no transition.
      if (toPath === fromPath) {
        if (to !== `${window.location.pathname}${window.location.search}${window.location.hash}`) go();
        return;
      }

      const direction = navDirection(fromPath, toPath);
      document.documentElement.dataset.nav = direction;
      activeRef.current?.skipTransition();

      const goPlain = () => {
        setPendingEnter(direction);
        go();
      };

      const doc = document as ViewTransitionDocument;
      const crossingAdmin = fromPath.startsWith('/admin') !== toPath.startsWith('/admin');
      if (!doc.startViewTransition || prefersReducedMotion() || document.visibilityState === 'hidden' || crossingAdmin) {
        goPlain();
        return;
      }

      setPendingEnter(null);
      let transition: Transition;
      try {
        transition = doc.startViewTransition(
          () =>
            new Promise<void>((resolve) => {
              if (superseded()) return resolve();
              let gaveUp = false;
              const timer = window.setTimeout(() => {
                gaveUp = true;
                if (!superseded()) {
                  arrivedRef.current = null;
                  setPendingEnter(direction);
                  transition.skipTransition();
                }
                resolve();
              }, MAX_HOLD_MS);
              arrivedRef.current = () => {
                // One tick for the new page to paint its first state. The route's loading
                // screen is not it: it has no sky to morph into, so wait it out (the timer
                // above still gives up at MAX_HOLD_MS).
                const settle = () => {
                  if (gaveUp || superseded()) return resolve();
                  if (document.querySelector('.ui-fullstate .ui-route-loader')) return void window.setTimeout(settle, 16);
                  window.clearTimeout(timer);
                  resolve();
                };
                window.setTimeout(settle, 16);
              };
              go();
            }),
        );
      } catch {
        goPlain();
        return;
      }
      activeRef.current = transition;
      const deadline = window.setTimeout(() => {
        if (gone || superseded()) return;
        transition.skipTransition();
        goPlain();
      }, CALLBACK_DEADLINE_MS);
      // A skipped transition rejects these; that is expected.
      transition.ready?.catch(ignore);
      transition.updateCallbackDone?.catch(ignore);
      await transition.finished.catch(ignore);
      // Only a callback that has run clears the deadline's job (`gone`).
      if (gone) window.clearTimeout(deadline);
      if (activeRef.current === transition) activeRef.current = null;
    },
    [router],
  );

  useEffect(() => {
    // No stopPropagation: a link's own onClick (closing a drawer, say) must still run.
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      // A tap during a transition lands on <html>, not on what the person sees. Drop the
      // animation and give the tap to the link under it. Links only: they are safe to repeat.
      const running = activeRef.current;
      if (running && event.target === document.documentElement) {
        const { clientX, clientY } = event;
        const page = pathRef.current;
        running.skipTransition();
        void running.finished.catch(ignore).then(() => {
          // Not if the next page arrived meanwhile: the person did not tap on that one.
          if (pathRef.current !== page) return;
          document.elementFromPoint(clientX, clientY)?.closest<HTMLAnchorElement>('a[href]')?.click();
        });
        return;
      }
      const anchor = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      const href = resolveHref(anchor);
      if (!href) return;
      if (normalizePath(href) === normalizePath(pathRef.current) && !href.includes('?')) {
        // Left to the router, but it still replaces whatever was on its way.
        intentRef.current += 1;
        return;
      }
      event.preventDefault();
      void navigate(href, {
        replace: anchor.dataset.replace === 'true',
        scroll: anchor.dataset.scroll !== 'false',
      });
    };
    const onPop = () => {
      intentRef.current += 1;
      activeRef.current?.skipTransition();
      document.documentElement.dataset.nav = 'back';
      setPendingEnter('back');
    };
    document.addEventListener('click', onClick, true);
    window.addEventListener('popstate', onPop);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('popstate', onPop);
    };
  }, [navigate]);

  const value = useMemo<MotionContextValue>(
    () => ({ navigate, isTransitioning: () => activeRef.current !== null }),
    [navigate],
  );

  return <MotionContext.Provider value={value}>{children}</MotionContext.Provider>;
}

export function useMotion(): MotionContextValue {
  const ctx = useContext(MotionContext);
  if (!ctx) throw new Error('useMotion must be used within MotionProvider');
  return ctx;
}

export function useMotionOptional(): MotionContextValue | null {
  return useContext(MotionContext);
}
