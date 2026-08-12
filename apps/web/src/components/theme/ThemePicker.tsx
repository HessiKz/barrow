'use client';

import { useEffect } from 'react';

const STORAGE_KEY = 'barrow-color-theme';

/** Forces sky blue and clears any saved orange theme. No UI — orange removed. */
export function ThemePicker() {
  useEffect(() => {
    document.documentElement.dataset.colorTheme = 'sky';
    try {
      localStorage.setItem(STORAGE_KEY, 'sky');
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new CustomEvent('barrow-theme-change', { detail: 'sky' }));
  }, []);

  return null;
}
