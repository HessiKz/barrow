'use client';

import Link from 'next/link';
import { DestPin, OriginDot } from '@/components/ui';
import { cn } from '@/lib/utils';
import styles from './RouteStops.module.css';

type Stop = { label?: string; detail?: string };

/**
 * Origin and destination on the route line; each end is a button. The line draws
 * once both ends are set.
 */
export function RouteStops({
  origin,
  destination,
  onOrigin,
  onDestination,
  originHref,
  destinationHref,
  compact,
  className,
}: {
  origin?: Stop;
  destination?: Stop;
  onOrigin?: () => void;
  onDestination?: () => void;
  /** Give these where a tap must work before hydration: the ends render as links. */
  originHref?: string;
  destinationHref?: string;
  /** Shorter rows, for the sheet over the map. */
  compact?: boolean;
  className?: string;
}) {
  const drawn = Boolean(origin?.label && destination?.label);
  const row = (kind: 'origin' | 'dest', stop: Stop | undefined, onClick?: () => void, href?: string) => {
    const name = kind === 'origin' ? 'مبدأ' : 'مقصد';
    const content = (
      <>
        <span className={styles.glyph}>{kind === 'origin' ? <OriginDot /> : <DestPin />}</span>
        <span className={styles.text}>
          <span className="sr-only">{name}: </span>
          <span className={cn(styles.label, !stop?.label && styles.empty)}>
            {stop?.label || (kind === 'origin' ? 'از کجا؟' : 'به کجا؟')}
          </span>
          {stop?.detail ? <span className={styles.detail}>{stop.detail}</span> : null}
        </span>
        {stop?.label ? <span className={styles.edit}>تغییر</span> : null}
      </>
    );
    return href ? (
      <Link href={href} className={styles.stop} onClick={onClick} data-stop={kind}>
        {content}
      </Link>
    ) : (
      <button type="button" className={styles.stop} onClick={onClick} data-stop={kind}>
        {content}
      </button>
    );
  };
  return (
    <div className={cn(styles.route, drawn && styles.drawn, compact && styles.compact, className)} style={{ viewTransitionName: 'route' }}>
      {row('origin', origin, onOrigin, originHref)}
      {row('dest', destination, onDestination, destinationHref)}
    </div>
  );
}
