'use client';

import type { Ref } from 'react';
import { cn } from '@/lib/utils';
import styles from './MapCenterPin.module.css';

/**
 * Fixed pin at the centre of a picking map. Its tip sits at y=80 of 80 (exact map centre).
 * Non-interactive (pointer-events: none) so drags starting on the pin move the map smoothly;
 * confirmation happens from the sheet's action button.
 */
export function MapCenterPin({
  label,
  kind = 'origin',
  moving = false,
  pinRef,
  // Kept optional for legacy callers; confirmation lives on the sheet's button.
  onConfirm: _onConfirm,
}: {
  label: string;
  kind?: 'origin' | 'dest';
  moving?: boolean;
  pinRef?: Ref<HTMLDivElement>;
  onConfirm?: () => void;
}) {
  return (
    <div
      ref={pinRef}
      className={cn('ui-map-pin', styles.pin, moving && styles.moving)}
      data-lifted={moving ? 'true' : 'false'}
      role="img"
      aria-label={label}
    >
      <span className={styles.head} aria-hidden="true">
        <svg width="64" height="80" viewBox="0 0 64 80" aria-hidden="true" focusable="false">
          {/* Tip shifted to y=80 of 80 so svg.bottom and the rendered tip coincide on map centre. */}
          <path d="M32 80 8 50A30 30 0 1 1 56 50Z" fill="#0B2B45" />
          {kind === 'dest' ? (
            <circle cx="32" cy="32" r="11.5" fill="#66BDEA" />
          ) : (
            /* the open ring */
            <path d="M27.51 21.41A11.5 11.5 0 1 1 21.41 27.51" fill="none" stroke="#66BDEA" strokeWidth="8" />
          )}
        </svg>
      </span>
      <span className={styles.burst} aria-hidden="true" />
      <span className={styles.ring} aria-hidden="true" />
      <span className={styles.shadow} aria-hidden="true" />
    </div>
  );
}

export default MapCenterPin;
