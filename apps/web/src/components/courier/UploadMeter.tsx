'use client';

import { persianDigits } from '@/lib/courier/jalali';
import { cn } from '@/lib/utils';
import styles from './UploadMeter.module.css';

/** Upload progress for one file. Screen readers get the percentage. */
export function UploadMeter({
  value,
  label,
  error,
  onRetry,
}: {
  value: number;
  label: string;
  error?: string;
  onRetry?: () => void;
}) {
  const pct = Math.round(Math.max(0, Math.min(100, value)));
  const done = pct >= 100 && !error;
  return (
    <div className={cn(styles.meter, error && styles.err, done && styles.done)} aria-live="polite">
      <div className={styles.row}>
        <span className={styles.label}>{error || label}</span>
        {!error ? <span className={styles.pct}>{persianDigits(pct)}٪</span> : null}
      </div>
      {!error ? (
        <div
          className={styles.track}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-label={label}
        >
          <span className={styles.fill} style={{ width: `${pct}%` }} />
        </div>
      ) : null}
      {error && onRetry ? (
        <button type="button" className={styles.retry} onClick={onRetry}>
          تلاش دوباره
        </button>
      ) : null}
    </div>
  );
}
