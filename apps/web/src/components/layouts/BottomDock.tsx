'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type DockItem = {
  href: string;
  label: string;
  /** Outline icon, 26px. For the center item: the 30px icon in the round button. */
  icon: ReactNode;
  /** The `...Fill` drawing, shown while active. */
  activeIcon?: ReactNode;
  match: (path: string) => boolean;
  /** The main action, in the notch. Keep it third of five. */
  center?: boolean;
  /** Center action only: a pulse ring while something is live. */
  live?: boolean;
};

/** White bar with a notch and the main button in it. Pages leave var(--dock-space) under their content. */
export function BottomDock({ items, ariaLabel }: { items: DockItem[]; ariaLabel: string }) {
  const path = usePathname();
  const center = items.find((i) => i.center);
  return (
    <>
      {/* Content fades out before the bar, so the notch only ever shows white. */}
      <div className="ui-dock-fade" aria-hidden="true" />
      <nav className="ui-dock" aria-label={ariaLabel}>
        <ul>
          {items.map((item) => {
            const active = item.match(path);
            return (
              <li key={item.href} className={item.center ? 'is-center' : undefined}>
                <Link href={item.href} aria-current={active ? 'page' : undefined} className={active ? 'is-active' : undefined}>
                  {item.center ? null : active ? (item.activeIcon ?? item.icon) : item.icon}
                  <span>{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
        {center ? (
          // The same destination as the labelled item under it, so hidden from keyboard and readers.
          <Link href={center.href} className={cn('ui-dock-fab', center.live && 'is-live')} tabIndex={-1} aria-hidden="true">
            {center.icon}
          </Link>
        ) : null}
      </nav>
    </>
  );
}

export default BottomDock;
