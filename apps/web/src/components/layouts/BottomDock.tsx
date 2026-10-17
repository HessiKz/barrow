'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { CSSProperties, ReactNode } from 'react';

export type DockItem = {
  href: string;
  label: string;
  icon: ReactNode;
  match: (path: string) => boolean;
  center?: boolean;
  /** Center action only: show the live pulse ring. */
  live?: boolean;
  /** Shown, but not tappable. */
  disabled?: boolean;
};

export function BottomDock({ items, ariaLabel }: { items: DockItem[]; ariaLabel: string }) {
  const path = usePathname();
  const activeIndex = items.findIndex((item) => !item.center && item.match(path));
  const style = {
    '--dock-n': items.length,
    '--dock-i': Math.max(0, activeIndex),
  } as CSSProperties;

  return (
    <nav className="bx-dock" aria-label={ariaLabel}>
      <div className="bx-dock-track" style={style} data-has-active={activeIndex >= 0 ? 'true' : 'false'}>
        <span className="bx-dock-glow" aria-hidden="true" />
        {items.map((item, index) => {
          const active = index === activeIndex;
          if (item.center) {
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`bx-dock-tab bx-dock-center${item.match(path) ? ' is-active' : ''}`}
                aria-label={item.label}
              >
                <span className={`bx-dock-fab${item.live ? ' is-live' : ''}`}>{item.icon}</span>
                <span className="bx-dock-label">{item.label}</span>
              </Link>
            );
          }
          if (item.disabled) {
            return (
              <button
                key={item.href}
                type="button"
                className="bx-dock-tab is-disabled"
                disabled
                aria-disabled="true"
              >
                <span className="bx-dock-icon">{item.icon}</span>
                <span className="bx-dock-label">{item.label}</span>
              </button>
            );
          }
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`bx-dock-tab${active ? ' is-active' : ''}`}
              aria-current={active ? 'page' : undefined}
            >
              <span className="bx-dock-icon">{item.icon}</span>
              <span className="bx-dock-label">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

export default BottomDock;
