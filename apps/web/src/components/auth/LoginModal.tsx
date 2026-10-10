'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { usePathname } from 'next/navigation';
import { useRouter } from '@/lib/motion/navigation';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { LoginPanel } from '@/components/auth/LoginPanel';
import { customerActionNeedsLogin } from '@/lib/auth/session-guard';

gsap.registerPlugin(useGSAP);

type LoginCtx = {
  open: boolean;
  requireLogin: () => Promise<boolean>;
  openLogin: () => void;
  closeLogin: (ok?: boolean) => void;
};

const Ctx = createContext<LoginCtx | null>(null);

export function useLoginModal() {
  const ctx = useContext(Ctx);
  if (!ctx) {
    return {
      open: false,
      requireLogin: async () => false,
      openLogin: () => {},
      closeLogin: () => {},
    };
  }
  return ctx;
}

export function LoginModalProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const waiters = useRef<Array<(ok: boolean) => void>>([]);
  const overlayRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const router = useRouter();

  const settle = useCallback((ok: boolean) => {
    const pending = waiters.current.splice(0);
    pending.forEach((fn) => fn(ok));
  }, []);

  const openLogin = useCallback(() => setOpen(true), []);

  const closeLogin = useCallback(
    (ok = false) => {
      setOpen(false);
      settle(ok);
    },
    [settle],
  );

  const requireLogin = useCallback(() => {
    return new Promise<boolean>((resolve) => {
      waiters.current.push(resolve);
      setOpen(true);
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!customerActionNeedsLogin(pathname)) return;
    fetch('/api/auth/me')
      .then((r) => {
        if (!cancelled && !r.ok) setOpen(true);
      })
      .catch(() => {
        if (!cancelled) setOpen(true);
      });
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  useGSAP(
    () => {
      const overlay = overlayRef.current;
      const sheet = sheetRef.current;
      if (!overlay || !sheet) return;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (open) {
        gsap.set(overlay, { autoAlpha: 1, pointerEvents: 'auto' });
        if (reduce) {
          gsap.set(sheet, { y: 0, autoAlpha: 1 });
          return;
        }
        const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
        tl.fromTo(overlay, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.28 }, 0);
        tl.fromTo(
          sheet,
          { y: 36, autoAlpha: 0, scale: 0.96 },
          { y: 0, autoAlpha: 1, scale: 1, duration: 0.48, ease: 'power4.out' },
          0.04,
        );
      } else {
        if (reduce) {
          gsap.set(overlay, { autoAlpha: 0, pointerEvents: 'none' });
          return;
        }
        const tl = gsap.timeline({ defaults: { ease: 'power2.in' } });
        tl.to(sheet, { y: 24, autoAlpha: 0, scale: 0.98, duration: 0.22 }, 0);
        tl.to(overlay, { autoAlpha: 0, duration: 0.2, pointerEvents: 'none' }, 0);
      }
    },
    { dependencies: [open], revertOnUpdate: true },
  );

  return (
    <Ctx.Provider value={{ open, requireLogin, openLogin, closeLogin }}>
      {children}
      <div
        ref={overlayRef}
        className={open ? 'bx-login-overlay is-open' : 'bx-login-overlay'}
        style={{ visibility: open ? 'visible' : 'hidden', pointerEvents: open ? 'auto' : 'none' }}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            closeLogin(false);
            if (customerActionNeedsLogin(pathname)) router.replace('/dashboard');
          }
        }}
      >
        <div
          ref={sheetRef}
          className="bx-login-sheet"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bx-login-dialog-title"
          onClick={(e) => e.stopPropagation()}
        >
          <button type="button" className="bx-login-close" aria-label="بستن" onClick={() => {
            closeLogin(false);
            if (customerActionNeedsLogin(pathname)) router.replace('/dashboard');
          }}>
            ×
          </button>
          <LoginPanel
            variant="customer"
            presentation="modal"
            onComplete={async () => closeLogin(true)}
          />
        </div>
      </div>
      <style>{`
        .bx-login-overlay {
          position: fixed;
          inset: 0;
          z-index: 80;
          display: grid;
          place-items: end center;
          padding: 12px 12px calc(12px + env(safe-area-inset-bottom, 0px));
          background: color-mix(in srgb, var(--ink-900) 46%, transparent);
          backdrop-filter: blur(10px);
          pointer-events: none;
        }
        .bx-login-overlay.is-open {
          pointer-events: auto;
        }
        .bx-login-sheet {
          width: min(430px, 100%);
          max-height: min(92dvh, 820px);
          overflow: auto;
          border-radius: 22px 22px 18px 18px;
          background:
            radial-gradient(ellipse 90% 40% at 50% -10%, color-mix(in srgb, var(--accent-600) 18%, transparent), transparent 60%),
            linear-gradient(180deg, var(--cream-100) 0%, var(--cream-50) 100%);
          box-shadow: 0 -18px 50px color-mix(in srgb, var(--ink-900) 22%, transparent);
          padding: 18px 18px 22px;
          position: relative;
        }
        .bx-login-close {
          position: absolute;
          top: 10px;
          left: 12px;
          width: 36px;
          height: 36px;
          border: 0;
          border-radius: 999px;
          background: color-mix(in srgb, var(--cream-200) 80%, #fff);
          color: var(--ink-700);
          font-size: 1.4rem;
          line-height: 1;
          cursor: pointer;
          z-index: 1;
        }
        @media (min-width: 720px) {
          .bx-login-overlay { place-items: center; }
          .bx-login-sheet { border-radius: 22px; }
        }
      `}</style>
    </Ctx.Provider>
  );
}
