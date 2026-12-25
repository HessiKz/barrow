'use client';

import { RouteLoader } from '@/components/ui/route-line';
import { MAP_COLORS } from '@/lib/maps/theme';

const SKELETON_STYLES = `
  .bx-map-skel {
    position: absolute;
    inset: 0;
    z-index: 4;
    overflow: hidden;
    display: grid;
    place-content: center;
    background-color: var(--bxm-land, ${MAP_COLORS.land});
    background-image:
      linear-gradient(to right, rgba(255, 255, 255, 0.85) 2px, transparent 2px),
      linear-gradient(to bottom, rgba(255, 255, 255, 0.85) 2px, transparent 2px);
    background-size: 56px 56px;
    padding: var(--bxm-inset-top, 0px) var(--bxm-inset-right, 0px)
      var(--bxm-inset-bottom, 0px) var(--bxm-inset-left, 0px);
  }
  .bx-map-skel-card {
    padding: 12px 18px;
    border-radius: var(--r-surface, 20px);
    background: color-mix(in srgb, #ffffff 92%, transparent);
    box-shadow: var(--shadow-float, 0 1px 2px rgb(11 43 69 / 0.1), 0 10px 28px -6px rgb(11 43 69 / 0.22));
  }
  .bx-map-skel.is-below-pin > .bx-map-skel-card {
    translate: 0 76px;
  }
`;

/**
 * Loading state of a map: the open ring turning, centred in the part
 * of the map that panels leave visible (see the `insets` prop).
 */
export function MapSkeleton({
  label = 'در حال آماده‌سازی نقشه',
  belowPin = false,
}: {
  label?: string;
  /** Keep clear of a pin the page draws in the middle of the map. */
  belowPin?: boolean;
}) {
  return (
    <div className={`bx-map-skel${belowPin ? ' is-below-pin' : ''}`}>
      <div className="bx-map-skel-card">
        <RouteLoader label={label} />
      </div>
      <style>{SKELETON_STYLES}</style>
    </div>
  );
}

export default MapSkeleton;
