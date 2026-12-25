'use client';

import { useEffect } from 'react';
import { toast } from '@/components/ui/toast';

/**
 * Registers /sw.js. A new version waits until the user accepts the update (or
 * closes every tab), so a page is never swapped under someone mid-form.
 */
export function ServiceWorkerManager() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    let accepted = false;

    const offer = (worker: ServiceWorker) => {
      toast('نسخهٔ تازه آماده است', {
        duration: 0,
        action: {
          label: 'به‌روزرسانی',
          onClick: () => {
            accepted = true;
            worker.postMessage({ type: 'SKIP_WAITING' });
          },
        },
      });
    };

    const onControllerChange = () => {
      if (accepted) window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    navigator.serviceWorker
      .register('/sw.js')
      .then((registration) => {
        if (registration.waiting && navigator.serviceWorker.controller) offer(registration.waiting);
        registration.addEventListener('updatefound', () => {
          const next = registration.installing;
          next?.addEventListener('statechange', () => {
            if (next.state === 'installed' && navigator.serviceWorker.controller) offer(next);
          });
        });
      })
      .catch(() => undefined);

    return () => navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
  }, []);
  return null;
}
