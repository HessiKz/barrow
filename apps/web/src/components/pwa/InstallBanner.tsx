'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const DISMISS_KEY = 'barrow-pwa-banner-dismissed';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

type WindowWithInstall = Window & { __barrowInstall?: BeforeInstallPromptEvent };

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
}

function bootPrompt(): BeforeInstallPromptEvent | null {
  if (typeof window === 'undefined') return null;
  return (window as WindowWithInstall).__barrowInstall ?? null;
}

export function InstallBanner() {
  const barRef = useRef<HTMLDivElement>(null);
  const deferred = useRef<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);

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

    setVisible(true);
    deferred.current = bootPrompt();

    const onPrompt = (e: Event) => {
      e.preventDefault();
      const ev = e as BeforeInstallPromptEvent;
      deferred.current = ev;
      (window as WindowWithInstall).__barrowInstall = ev;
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
    const ev = deferred.current ?? bootPrompt();
    if (ev?.prompt) {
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
      return;
    }
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'بارو', url: window.location.origin });
      } catch {
        /* user cancelled */
      }
    }
  };

  if (!visible) return null;

  return (
    <div ref={barRef} className="bx-pwa-banner" role="region" aria-label="نصب برنامه">
      <img src="/icons/favicon-32.png" width={28} height={28} alt="" />
      <div className="bx-pwa-copy">
        <strong>بارو را نصب کنید</strong>
        <span>مثل اپلیکیشن، روی صفحه اصلی گوشی.</span>
      </div>
      <button type="button" className="bx-pwa-install" onClick={() => void install()}>
        نصب
      </button>
      <button type="button" className="bx-pwa-close" onClick={dismiss} aria-label="بستن">
        ×
      </button>
    </div>
  );
}
