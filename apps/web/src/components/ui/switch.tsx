'use client';

import type { ReactNode } from 'react';
import { useId } from 'react';
import { cn } from '@/lib/utils';

export function Switch({
  checked,
  onChange,
  disabled,
  loading,
  label,
  description,
  hideLabel,
  className,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  loading?: boolean;
  /** Always the accessible name; visible unless hideLabel. */
  label: ReactNode;
  description?: ReactNode;
  hideLabel?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn('ui-switch-row', className)}>
      <div className={hideLabel ? 'sr-only' : 'ui-switch-text'}>
        <span id={`${id}-l`}>{label}</span>
        {description ? <small id={`${id}-d`}>{description}</small> : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-l`}
        aria-describedby={description ? `${id}-d` : undefined}
        aria-busy={loading || undefined}
        disabled={disabled || loading}
        className="ui-switch"
        onClick={() => onChange(!checked)}
      >
        <span />
      </button>
    </div>
  );
}
