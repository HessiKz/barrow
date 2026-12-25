'use client';

import { CloseIcon, SmartphoneIcon } from '@/components/icons/v2';
import { useEffect, useState } from 'react';
import { InstallGuide } from '@/components/pwa/InstallGuide';
import { Button, IconButton } from '@/components/ui/button';

const DISMISS_KEY = 'barrow-pwa-banner-dismissed';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};
type WindowWithInstall = Window & { __barrowInstall?: BeforeInstallPromptEvent | null };

function isStandalone(): boolean {
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
}

/**
 * Dismissible "install the app" row for the home and account pages. Renders
 * nothing when already installed or dismissed. `dismissible={false}` keeps it
 * (account page).
 */
export function InstallRow({ dismissible = true, className }: { dismissible?: boolean; className?: string }) {
  const [visible, setVisible] = useState(false);
  const [guide, setGuide] = useState(false);

  useEffect(() => {
    if (isStandalone()) return;
    if (dismissible) {
      try {
        if (localStorage.getItem(DISMISS_KEY) === '1') return;
      } catch {
        /* storage blocked */
      }
    }
    setVisible(true);
    const installed = () => setVisible(false);
    window.addEventListener('appinstalled', installed);
    return () => window.removeEventListener('appinstalled', installed);
  }, [dismissible]);

  if (!visible) return null;

  const install = async () => {
    const w = window as WindowWithInstall;
    const prompt = w.__barrowInstall;
    if (!prompt) {
      setGuide(true);
      return;
    }
    w.__barrowInstall = null;
    await prompt.prompt();
    if ((await prompt.userChoice).outcome === 'accepted') setVisible(false);
  };

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* storage blocked */
    }
    setVisible(false);
  };

  return (
    <div className={className ? `ui-install-row ${className}` : 'ui-install-row'}>
      <span className="ui-row-icon" aria-hidden="true">
        <SmartphoneIcon size={23} />
      </span>
      <div>
        <strong>نصب بارو روی گوشی</strong>
        <span className="ui-install-sub">باز کردن سریع‌تر از صفحهٔ اصلی</span>
      </div>
      <Button size="sm" variant="secondary" onClick={install}>
        نصب
      </Button>
      {dismissible ? (
        <IconButton label="دیگر نشان نده" onClick={dismiss}>
          <CloseIcon size={20} />
        </IconButton>
      ) : null}
      <InstallGuide open={guide} onClose={() => setGuide(false)} />
    </div>
  );
}

export default InstallRow;
