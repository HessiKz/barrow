'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useRouter } from '@/lib/motion/navigation';
import { useModal } from '@/lib/ui/use-modal';
import { usePresence } from '@/lib/ui/use-presence';
import { LoginPanel } from '@/components/auth/LoginPanel';
import { customerActionNeedsLogin } from '@/lib/auth/session-guard';
import { cn } from '@/lib/utils';
import styles from './login-modal.module.css';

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
  const sheetRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const router = useRouter();
  // Nothing is in the DOM while closed, so a signed-in visitor never sees it.
  const { mounted, closing } = usePresence(open);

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

  // Only a definite 401/403 opens the sheet. A failed or slow check is not a sign-out.
  useEffect(() => {
    if (!customerActionNeedsLogin(pathname)) return;
    const ac = new AbortController();
    fetch('/api/auth/me', { signal: ac.signal })
      .then((r) => {
        if (r.status === 401 || r.status === 403) setOpen(true);
      })
      .catch(() => undefined);
    return () => ac.abort();
  }, [pathname]);

  const dismiss = useCallback(() => {
    closeLogin(false);
    if (customerActionNeedsLogin(pathname)) router.replace('/dashboard');
  }, [closeLogin, pathname, router]);

  // Focus trap, Escape and focus restore.
  useModal(sheetRef, open, dismiss);

  return (
    <Ctx.Provider value={{ open, requireLogin, openLogin, closeLogin }}>
      {children}
      {mounted ? (
        <div
          className={cn(styles.overlay, closing && styles.closing)}
          onClick={(e) => {
            if (e.target === e.currentTarget) dismiss();
          }}
        >
          <div
            ref={sheetRef}
            tabIndex={-1}
            className={styles.sheet}
            role="dialog"
            aria-modal="true"
            aria-label="ورود به بارو"
            onClick={(e) => e.stopPropagation()}
          >
            <button type="button" className={styles.close} aria-label="بستن" onClick={dismiss}>
              <span aria-hidden="true">×</span>
            </button>
            <LoginPanel
              variant="customer"
              presentation="modal"
              onComplete={async (role) => closeLogin(role === 'customer')}
            />
          </div>
        </div>
      ) : null}
    </Ctx.Provider>
  );
}
