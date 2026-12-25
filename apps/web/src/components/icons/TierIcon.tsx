import type { SVGProps } from 'react';
import { ART, ART_MONO, type VehicleKind, type VehiclePaint } from './vehicles/art';

/**
 * white: on white (paint a). sky: on the sky field (paint c). night: on night (sky wheels).
 * mono: one colour, currentColor.
 */
export type VehicleTone = 'white' | 'sky' | 'night' | 'mono';

const SKY_PAINT: VehiclePaint = { s: '#FFFFFF', d: '#BFE3F7', w: '#0B3A5E', l: '#F9D9BB', t: '#E8883A' };
const PAINT: Record<Exclude<VehicleTone, 'mono'>, VehiclePaint> = {
  white: { s: '#5DB6E8', d: '#0E6BA8', w: '#0B3A5E', l: '#F6D0AC', t: '#E8883A' },
  sky: SKY_PAINT,
  night: { ...SKY_PAINT, w: '#66BDEA' },
};

const BOX = { width: 120, height: 88.4 } as const;

export type TierVisual = 'gari' | 'hand_cart' | 'dolly' | 'walk' | 'four_wheel' | 'two_wheel' | 'on_foot';

const KIND: Record<TierVisual, VehicleKind> = {
  gari: 'gari',
  four_wheel: 'gari',
  hand_cart: 'hand_cart',
  dolly: 'dolly',
  two_wheel: 'dolly',
  walk: 'walk',
  on_foot: 'walk',
};

export type VehicleProps = {
  /** Rendered height in px (the width follows, 1.36x). `glyph` is size wide. */
  size?: number;
  className?: string;
  /** `illustration` in colour, `glyph` one colour for chips and tight places. */
  variant?: 'illustration' | 'glyph';
  tone?: VehicleTone;
  /** false draws the empty vehicle. */
  load?: boolean;
  /** Optional accessible name. Omit it for decorative use next to a visible label. */
  title?: string;
} & Omit<SVGProps<SVGSVGElement>, 'width' | 'height' | 'title'>;

export function TierIcon({
  tier,
  size = 48,
  variant = 'illustration',
  tone,
  load = true,
  title,
  className,
  ...props
}: { tier: TierVisual } & VehicleProps) {
  const paint = tone ?? (variant === 'glyph' ? 'mono' : 'white');
  const kind = KIND[tier] ?? 'walk';
  const width = variant === 'glyph' ? size : (size * BOX.width) / BOX.height;
  const height = variant === 'glyph' ? (size * BOX.height) / BOX.width : size;
  return (
    <svg
      viewBox={`0 0 ${BOX.width} ${BOX.height}`}
      width={width}
      height={height}
      className={className ? `veh-ill ${className}` : 'veh-ill'}
      data-kind={kind}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
      {...props}
    >
      {paint === 'mono' ? ART_MONO[kind](load) : ART[kind](PAINT[paint], load)}
    </svg>
  );
}

export const GariIcon = (p: VehicleProps) => <TierIcon tier="gari" {...p} />;
export const HandCartIcon = (p: VehicleProps) => <TierIcon tier="hand_cart" {...p} />;
export const DollyIcon = (p: VehicleProps) => <TierIcon tier="dolly" {...p} />;
export const WalkIcon = (p: VehicleProps) => <TierIcon tier="walk" {...p} />;

export default TierIcon;
