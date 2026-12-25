'use client';

import { useEffect } from 'react';

/** The browser status bar follows the field at the top of the screen. */
export const STATUS_COLOR = { day: '#66BDEA', night: '#0A2540' } as const;

export function setStatusColor(tone: keyof typeof STATUS_COLOR) {
  if (typeof document === 'undefined') return;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', STATUS_COLOR[tone]));
}

/** Sets it while mounted and returns it to day afterwards. */
export function useStatusColor(tone: keyof typeof STATUS_COLOR, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    setStatusColor(tone);
    return () => setStatusColor('day');
  }, [tone, enabled]);
}
