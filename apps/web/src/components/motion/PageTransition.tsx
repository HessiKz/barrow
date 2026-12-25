'use client';

import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { takePendingEnter } from '@/components/motion/MotionProvider';

/**
 * Wraps each route (used by the template.tsx files). With View Transitions the
 * browser animates the change; otherwise the new page plays a CSS enter. The
 * attribute is removed afterwards so no transform stays on an ancestor of a map.
 */
export function PageTransition({ children, className }: { children: ReactNode; className?: string }) {
  const [enter, setEnter] = useState(takePendingEnter);
  // A template is kept when only a deeper segment changes (list to detail), so the
  // enter is picked up on every path change, not only on mount.
  const pathname = usePathname();
  const [seen, setSeen] = useState(pathname);
  if (seen !== pathname) {
    setSeen(pathname);
    setEnter(takePendingEnter());
  }

  useLayoutEffect(() => {
    if (!enter) window.dispatchEvent(new CustomEvent('barrow:stage-settled'));
  }, [enter]);

  useEffect(() => {
    if (!enter) return;
    const id = window.setTimeout(() => setEnter(null), 400);
    return () => window.clearTimeout(id);
  }, [enter]);

  return (
    <div className={className ? `ui-page ${className}` : 'ui-page'} data-enter={enter ?? undefined}>
      {children}
    </div>
  );
}

export default PageTransition;
