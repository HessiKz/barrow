'use client';

import { useLayoutEffect, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';

/** Path of the last admin page shown; the template remounts on every navigation. */
let lastPath: string | null = null;

const depth = (path: string) => path.split('/').filter(Boolean).length;

/**
 * The old admin page change: a short slide when going deeper or back, nothing on
 * a cold load, between pages of the same depth, or around the maps.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [motion, setMotion] = useState('');

  useLayoutEffect(() => {
    const from = lastPath;
    lastPath = pathname;
    if (!from || pathname.startsWith('/admin/map') || depth(from) === depth(pathname)) return setMotion('');
    setMotion(depth(pathname) > depth(from) ? 'adl-slide-start' : 'adl-slide-end');
  }, [pathname]);

  return (
    <div className={motion} onAnimationEnd={() => setMotion('')} style={{ minHeight: '100%' }}>
      {children}
    </div>
  );
}
