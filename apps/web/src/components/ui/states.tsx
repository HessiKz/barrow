'use client';

import type { ReactNode } from 'react';
import { ART } from '@/components/icons/vehicles/art';
import { TierIcon } from '@/components/icons/TierIcon';
import { RefreshIcon, WifiOffIcon } from '@/components/icons/v2';
import { Button } from '@/components/ui/button';
import { errorMessage, isApiError } from '@/lib/http/api';
import { cn } from '@/lib/utils';

/** The empty cart. */
export function EmptyCart({ height = 92 }: { height?: number }) {
  return <TierIcon tier="gari" load={false} size={height} />;
}

/** The cart with its box fallen off: something failed. */
export function BrokenCart({ height = 92 }: { height?: number }) {
  return (
    <svg viewBox="0 0 164 88.4" width={(height * 164) / 88.4} height={height} aria-hidden="true" focusable="false">
      {ART.gari({ s: '#5DB6E8', d: '#0E6BA8', w: '#0B3A5E', l: '#F6D0AC', t: '#E8883A' }, false)}
      <g transform="rotate(19 124 88)">
        <rect x="124" y="57" width="31" height="31" rx="2" fill="#F6D0AC" />
        <path d="M138.5 57h7.4l-9 15.5h-7.4z" fill="#E8883A" />
      </g>
    </svg>
  );
}

/** Nothing here yet: the empty cart. Say what to do next and give the action. */
export function EmptyState({
  title,
  description,
  action,
  icon,
  compact,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  /** Replaces the cart. */
  icon?: ReactNode;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('ui-state', compact && 'ui-state--compact', className)}>
      <span className="ui-state-art" aria-hidden="true">
        {icon ?? <EmptyCart height={compact ? 72 : 92} />}
      </span>
      <h2>{title}</h2>
      {description ? <p>{description}</p> : null}
      {action ? <div className="ui-state-action">{action}</div> : null}
    </div>
  );
}

/**
 * Something failed. Pass the thrown error: an ApiError gives its Persian message.
 * Offline is night; not found is the empty cart; anything else is the broken cart.
 */
export function ErrorState({
  error,
  title,
  description,
  onRetry,
  action,
  compact,
  className,
}: {
  error?: unknown;
  title?: ReactNode;
  description?: ReactNode;
  onRetry?: () => void;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
}) {
  const notFound = isApiError(error) && error.status === 404;
  const offline = isApiError(error) && (error.code === 'offline' || error.code === 'network');
  return (
    <div
      role="alert"
      className={cn(
        'ui-state',
        offline ? 'ui-state--offline' : notFound ? 'ui-state--missing' : 'ui-state--error',
        compact && 'ui-state--compact',
        className,
      )}
    >
      <span className="ui-state-art" aria-hidden="true">
        {offline ? <WifiOffIcon size={58} /> : notFound ? <EmptyCart height={compact ? 72 : 92} /> : <BrokenCart height={compact ? 72 : 92} />}
      </span>
      <h2>{title ?? (notFound ? 'پیدا نشد' : offline ? 'اینترنت وصل نیست' : 'بارگذاری نشد')}</h2>
      <p>{description ?? errorMessage(error)}</p>
      <div className="ui-state-action">
        {onRetry && !notFound ? (
          <Button variant={offline ? 'white' : 'primary'} icon={<RefreshIcon size={20} />} onClick={onRetry}>
            دوباره
          </Button>
        ) : null}
        {action}
      </div>
    </div>
  );
}
