'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const DISMISS_KEY = 'barrow-pwa-banner-dismissed';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
}

function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function InstallBanner() {
  const barRef = useRef<HTMLDivElement>(null);
  const deferred = useRef<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [ios, setIos] = useState(false);
  const [canPrompt, setCanPrompt] = useState(false);

  const clearHeight = useCallback(() => {
    document.documentElement.style.removeProperty('--pwa-banner-h');
  }, []);

  useEffect(() => {
    if (isStandalone()) {
      setVisible(false);
      return;
    }
    try {
      if (localStorage.getItem(DISMISS_KEY) === '1') {
        setVisible(false);
        return;
      }
    } catch {
      /* ignore */
    }

    setIos(isIos());
    setVisible(true);

    const onPrompt = (e: Event) => {
      e.preventDefault();
      deferred.current = e as BeforeInstallPromptEvent;
      setCanPrompt(true);
      setVisible(true);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }

    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  useEffect(() => {
    const el = barRef.current;
    if (!visible || !el) {
      clearHeight();
      return;
    }
    const apply = () => {
      document.documentElement.style.setProperty('--pwa-banner-h', `${el.offsetHeight}px`);
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => {
      ro.disconnect();
      clearHeight();
    };
  }, [visible, clearHeight]);

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* ignore */
    }
    setVisible(false);
    clearHeight();
  };

  const install = async () => {
    const ev = deferred.current;
    if (!ev) return;
    await ev.prompt();
    try {
      const choice = await ev.userChoice;
      if (choice.outcome === 'accepted') {
        setVisible(false);
        clearHeight();
      }
    } catch {
      /* ignore */
    }
  };

  if (!visible) return null;

  return (
    <div ref={barRef} className="bx-pwa-banner" role="region" aria-label="نصب برنامه">
      <img src="/icons/favicon-32.png" width={28} height={28} alt="" />
      <div className="bx-pwa-copy">
        <strong>بارو را نصب کنید</strong>
        <span>
          {ios
            ? 'از دکمه اشتراک‌گذاری، Add to Home Screen را بزنید.'
            : canPrompt
              ? 'مثل اپلیکیشن، روی صفحه اصلی گوشی.'
              : 'از منوی مرورگر، «نصب برنامه» را بزنید.'}
        </span>
      </div>
      {canPrompt && !ios ? (
        <button type="button" className="bx-pwa-install" onClick={() => void install()}>
          نصب
        </button>
      ) : null}
      <button type="button" className="bx-pwa-close" onClick={dismiss} aria-label="بستن">
        ×
      </button>
    </div>
  );
}
