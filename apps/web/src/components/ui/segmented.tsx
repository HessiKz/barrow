'use client';

import { useId, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type SegmentedOption<T extends string> = { value: T; label: ReactNode; disabled?: boolean };

/** One of a few choices. Native radios, so arrow keys work. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: SegmentedOption<T>[];
  /** Accessible name of the group. */
  label: string;
  className?: string;
}) {
  const name = useId();
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('ui-segmented', className)}
      style={{ '--n': options.length, '--i': index } as CSSProperties}
    >
      <span className="ui-segmented-thumb" aria-hidden="true" />
      {options.map((o) => (
        <label key={o.value} className={cn('ui-segment', o.value === value && 'is-on')}>
          <input
            type="radio"
            name={name}
            value={o.value}
            checked={o.value === value}
            disabled={o.disabled}
            onChange={() => onChange(o.value)}
          />
          <span>{o.label}</span>
        </label>
      ))}
    </div>
  );
}
