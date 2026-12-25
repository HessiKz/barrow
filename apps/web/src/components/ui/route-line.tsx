import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import type { TierVisual, VehicleTone } from '@/components/icons/TierIcon';
import { VehicleIcon } from '@/components/ui/vehicle-icon';
import { cn } from '@/lib/utils';

/** The open ring: origin. */
export function RingMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg className={cn('ui-ring-mark', className)} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8.87 5.29A7.4 7.4 0 1 1 5.29 8.87" fill="none" stroke="currentColor" strokeWidth="5.2" />
    </svg>
  );
}

/** The pin: destination. */
export function PinMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg className={cn('ui-pin-mark', className)} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 23 4.7 14.2A9 9 0 1 1 19.3 14.2ZM12 5.7A3.3 3.3 0 1 0 12 12.3 3.3 3.3 0 0 0 12 5.7Z"
        fill="currentColor"
        fillRule="evenodd"
      />
    </svg>
  );
}

export const OriginDot = ({ className }: { className?: string }) => <RingMark className={className} />;
export const DestPin = ({ className }: { className?: string }) => <PinMark className={className} />;

export type RouteStop = {
  label: ReactNode;
  detail?: ReactNode;
  /** At the end of the row (pencil, chevron). */
  trailing?: ReactNode;
  /** Makes the stop a link or a button ("از کجا؟"). */
  href?: string;
  onClick?: () => void;
};

export type RouteLineProps = {
  origin: RouteStop;
  destination: RouteStop;
  /**
   * vertical: ring, sky line, pin (cards, forms, detail).
   * compact: one line each, smaller (lists).
   * progress: the Road with end labels (live order).
   */
  variant?: 'vertical' | 'compact' | 'progress';
  /** Taller rows with a divider between them (home "from / to"). */
  divided?: boolean;
  /** 0 to 1, progress variant only. */
  progress?: number;
  /** Stands on the road, usually a VehicleIcon. */
  marker?: ReactNode;
  /** For use on night. */
  inverted?: boolean;
  /** view-transition-name, to carry the line between pages. Unique per page. */
  transitionName?: string;
  className?: string;
};

function Stop({ stop, what, glyph }: { stop: RouteStop; what: string; glyph: ReactNode }) {
  const inner = (
    <>
      <i>{glyph}</i>
      <span className="grow">
        <span className="sr-only">{what}: </span>
        <b>{stop.label}</b>
        {stop.detail ? <small>{stop.detail}</small> : null}
      </span>
      {stop.trailing ? <span className="ui-route-trailing">{stop.trailing}</span> : null}
    </>
  );
  return (
    <li className="ui-route-stop">
      {stop.href ? (
        <Link href={stop.href} className="ui-route-hit">
          {inner}
        </Link>
      ) : stop.onClick ? (
        <button type="button" className="ui-route-hit" onClick={stop.onClick}>
          {inner}
        </button>
      ) : (
        <span className="ui-route-hit">{inner}</span>
      )}
    </li>
  );
}

export function RouteLine({
  origin,
  destination,
  variant = 'vertical',
  divided,
  progress = 0,
  marker,
  inverted,
  transitionName,
  className,
}: RouteLineProps) {
  const style = { viewTransitionName: transitionName } as CSSProperties;

  if (variant === 'progress') {
    return (
      <div className={className} style={style}>
        <Road progress={progress} inverted={inverted} start={origin.label} end={destination.label}>
          {marker}
        </Road>
      </div>
    );
  }

  return (
    <ol
      className={cn('ui-route', `ui-route--${variant}`, divided && 'is-divided', inverted && 'is-inverted', className)}
      style={style}
    >
      <Stop stop={origin} what="مبدأ" glyph={<RingMark />} />
      <Stop stop={destination} what="مقصد" glyph={<PinMark />} />
    </ol>
  );
}

export type RoadProps = {
  /** 0 to 1, measured from the right. */
  progress: number;
  /** Draws this order's vehicle on the road. Or pass your own marker as children. */
  tier?: TierVisual | string;
  /** Vehicle height in px. */
  size?: number;
  /** Wheels turn only while the order is moving. */
  moving?: boolean;
  /** On white (sheets): sky line, blue vehicle. Otherwise on the field: ink line, white vehicle. */
  onWhite?: boolean;
  inverted?: boolean;
  tone?: VehicleTone;
  start?: ReactNode;
  end?: ReactNode;
  children?: ReactNode;
  className?: string;
};

/** Horizontal progress: the vehicle stands on the road, wheels touching. */
export function Road({
  progress,
  tier,
  size = 52,
  moving,
  onWhite,
  inverted,
  tone,
  start,
  end,
  children,
  className,
}: RoadProps) {
  const p = Math.min(1, Math.max(0, progress));
  const marker =
    children ??
    (tier ? (
      <VehicleIcon tier={tier} size={size} state={moving ? 'moving' : 'idle'} tone={tone ?? (inverted ? 'night' : onWhite ? 'white' : 'sky')} />
    ) : null);
  return (
    <div className={cn('ui-road-wrap', className)} style={{ '--p': p } as CSSProperties}>
      <div
        className={cn('ui-road', onWhite && 'on-white', inverted && 'is-night')}
        style={{ '--h': `${size + 5}px`, '--vw': `${(size * 120) / 88.4}px` } as CSSProperties}
        role="progressbar"
        aria-label="پیشرفت مسیر"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(p * 100)}
      >
        <i className="ui-road-fill" aria-hidden="true" />
        <span className="ui-road-mover">
          <span>{marker}</span>
        </span>
      </div>
      {start || end ? (
        <div className="ui-road-ends">
          <span>{start}</span>
          <span>{end}</span>
        </div>
      ) : null}
    </div>
  );
}

/** Loading indicator: the open ring turning. */
export function RouteLoader({ label = 'در حال بارگذاری…' }: { label?: string }) {
  return (
    <div className="ui-route-loader" role="status">
      <span className="ui-spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
