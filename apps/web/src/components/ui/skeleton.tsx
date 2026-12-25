import type { CSSProperties } from 'react';
import { cn } from '@/lib/utils';

export function Skeleton({ width, height = 16, radius, className, style }: {
  width?: number | string;
  height?: number | string;
  radius?: number | string;
  className?: string;
  style?: CSSProperties;
}) {
  return <span className={cn('ui-skeleton', className)} style={{ width, height, borderRadius: radius, ...style }} aria-hidden="true" />;
}

function Busy({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div role="status" aria-label="در حال بارگذاری" className={className}>
      {children}
    </div>
  );
}

export function SkeletonText({ lines = 3 }: { lines?: number }) {
  return (
    <Busy className="ui-skeleton-text">
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} width={i === lines - 1 ? '55%' : '100%'} height={14} />
      ))}
    </Busy>
  );
}

/** Shaped like a list of ListRows. */
export function SkeletonList({ rows = 4 }: { rows?: number }) {
  return (
    <Busy className="ui-skeleton-list">
      {Array.from({ length: rows }, (_, i) => (
        <div className="ui-row" key={i}>
          <Skeleton width={44} height={44} radius={14} />
          <span className="ui-row-main" style={{ gap: 8 }}>
            <Skeleton width="62%" height={14} />
            <Skeleton width="38%" height={12} />
          </span>
          <Skeleton width={64} height={18} radius={4} />
        </div>
      ))}
    </Busy>
  );
}

export function SkeletonStats({ count = 3 }: { count?: number }) {
  return (
    <Busy className="ui-stat-grid">
      {Array.from({ length: count }, (_, i) => (
        <div className="ui-stat" key={i}>
          <Skeleton width="50%" height={12} />
          <Skeleton width="70%" height={26} />
        </div>
      ))}
    </Busy>
  );
}

/** Shaped like a detail page: heading, route card, rows. */
export function SkeletonPage() {
  return (
    <Busy className="ui-skeleton-page">
      <Skeleton width="45%" height={28} />
      <div className="ui-surface ui-surface--padded ui-skeleton-text">
        <Skeleton width="80%" />
        <Skeleton width="65%" />
      </div>
      <SkeletonList rows={3} />
    </Busy>
  );
}
