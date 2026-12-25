'use client';

import { WifiOffIcon } from '@/components/icons/v2';
import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
}

/** Shown by every shell while the device is offline. */
export function ConnectionNotice() {
  if (useOnline()) return null;
  return (
    <div className="ui-offline" role="status">
      <WifiOffIcon size={18} />
      <span>اینترنت قطع است. اطلاعات ممکن است قدیمی باشد.</span>
    </div>
  );
}
