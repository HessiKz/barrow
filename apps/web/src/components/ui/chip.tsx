'use client';

import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { toPersianDigits } from '@barrow/types';
import { cn } from '@/lib/utils';

/** A filter or choice pill. Pass `selected` for toggle semantics. */
export function Chip({
  selected,
  count,
  icon,
  className,
  children,
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean; count?: number; icon?: ReactNode }) {
  return (
    <button type={type} aria-pressed={selected} className={cn('ui-chip', selected && 'is-on', className)} {...props}>
      {icon}
      <span>{children}</span>
      {count === undefined ? null : <span className="ui-chip-count">{toPersianDigits(count)}</span>}
    </button>
  );
}

/** Horizontally scrolling row for chips. */
export function ChipRow({ children, label, className }: { children: ReactNode; label?: string; className?: string }) {
  return (
    <div role="group" aria-label={label} className={cn('ui-chip-row', className)}>
      {children}
    </div>
  );
}
