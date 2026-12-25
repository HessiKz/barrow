'use client';

import { Road } from '@/components/ui/route-line';
import { STAGE_LABELS, isVehicleMoving, progressFraction } from '@/lib/orders/status';

/**
 * Where the order is: the Road, with the order's vehicle standing on it. `inverted`
 * is for night; `onWhite` for sheets (default), false on the sky field.
 */
export function OrderProgress({
  status,
  tier,
  inverted,
  onWhite = true,
  size = 52,
  start,
  end,
  className,
}: {
  status: string;
  tier?: string;
  inverted?: boolean;
  onWhite?: boolean;
  size?: number;
  /** Labels under the two ends; default: the first and last stage names. */
  start?: React.ReactNode;
  end?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={className} dir="rtl">
      <Road
        progress={progressFraction(status)}
        tier={tier}
        size={size}
        moving={isVehicleMoving(status)}
        inverted={inverted}
        onWhite={onWhite && !inverted}
        start={start ?? STAGE_LABELS[0]}
        end={end ?? STAGE_LABELS[STAGE_LABELS.length - 1]}
      />
    </div>
  );
}

export default OrderProgress;
