'use client';

import { toPersianDigits } from '@barrow/types';
import { ShareIcon, SmartphoneIcon } from '@/components/icons/v2';
import { Sheet } from '@/components/shared/Sheet';
import { Button } from '@/components/ui/button';

function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function KebabIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <circle cx="9" cy="4" r="1.55" fill="currentColor" />
      <circle cx="9" cy="9" r="1.55" fill="currentColor" />
      <circle cx="9" cy="14" r="1.55" fill="currentColor" />
    </svg>
  );
}

/** How to add the app to the home screen, for browsers with no install prompt. */
export function InstallGuide({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ios = typeof navigator !== 'undefined' && isIos();
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="نصب بارو روی گوشی"
      footer={
        <Button block onClick={onClose}>
          متوجه شدم
        </Button>
      }
    >
      <ol className="ui-install-steps">
        <li>
          <b>{toPersianDigits('1')}</b>
          {ios ? (
            <span>
              در نوار مرورگر دکمهٔ اشتراک‌گذاری <ShareIcon size={20} /> را بزنید.
            </span>
          ) : (
            <span>
              منوی مرورگر <KebabIcon /> را باز کنید.
            </span>
          )}
        </li>
        <li>
          <b>{toPersianDigits('2')}</b>
          {ios ? (
            <span>«افزودن به صفحه اصلی» را انتخاب کنید.</span>
          ) : (
            <span>
              «نصب برنامه» <SmartphoneIcon size={20} /> یا «افزودن به صفحه اصلی» را انتخاب کنید.
            </span>
          )}
        </li>
      </ol>
    </Sheet>
  );
}
