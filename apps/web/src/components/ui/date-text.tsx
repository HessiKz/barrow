'use client';

import { useEffect, useState } from 'react';
import { formatDate, formatDateTime, formatRelative, type DateMode } from '@/lib/format/date';

/** Jalali date. In "auto" mode it is relative when under a day old. */
export function DateText({ value, mode = 'auto', className }: { value?: string | Date | null; mode?: DateMode; className?: string }) {
  const date = value ? new Date(value) : null;
  const valid = date !== null && !Number.isNaN(date.getTime());
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!valid || (mode !== 'auto' && mode !== 'relative')) return;
    const id = window.setInterval(() => setTick((n) => n + 1), 60_000);
    return () => window.clearInterval(id);
  }, [valid, mode]);

  if (!valid) return <span className={className}>—</span>;
  return (
    <time dateTime={date.toISOString()} title={formatDateTime(date)} className={className} suppressHydrationWarning>
      {mode === 'date'
        ? formatDate(date)
        : mode === 'datetime'
          ? formatDateTime(date)
          : formatRelative(date, mode === 'relative')}
    </time>
  );
}
