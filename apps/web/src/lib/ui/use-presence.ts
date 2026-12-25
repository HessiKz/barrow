'use client';

import { useEffect, useState } from 'react';

export function usePresence(open: boolean, exitMs = 200) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    const id = window.setTimeout(() => setMounted(false), exitMs);
    return () => window.clearTimeout(id);
  }, [open, exitMs]);
  return { mounted, closing: !open && mounted };
}
