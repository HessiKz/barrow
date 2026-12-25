import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * The screen's primary action, held at the bottom. `aboveDock` keeps it clear of
 * the bottom dock on screens that show one.
 */
export function StickyAction({ children, aboveDock, className }: { children: ReactNode; aboveDock?: boolean; className?: string }) {
  return <div className={cn('ui-sticky-action', aboveDock && 'is-above-dock', className)}>{children}</div>;
}
