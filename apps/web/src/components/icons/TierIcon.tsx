'use client';

import type { SVGProps } from 'react';

type IconProps = { size?: number; className?: string } & Omit<SVGProps<SVGSVGElement>, 'width' | 'height'>;

/** Sky art trimmed to the blue tile (4px margin) so every tier sits the same distance above its label. */
const SRC = {
  gari: '/icons/services/gari-v2-tile.webp',
  handCart: '/icons/services/gari-two-wheel-tile.webp',
  dolly: '/icons/services/bike-tile.webp',
  walk: '/icons/services/walk-tile.webp',
} as const;

/** Wide art is width-bound in a square well and reads small; widen its well, keep the height. */
const WIDEN = {
  [SRC.gari]: 1.45,
  [SRC.dolly]: 1.2,
} as Record<string, number>;

function ServiceImg({
  src,
  size = 48,
  className,
  alt,
}: {
  src: string;
  size?: number;
  className?: string;
  alt: string;
}) {
  const width = Math.round(size * (WIDEN[src] ?? 1));
  return (
    <span className={`bx-tier-well${className ? ` ${className}` : ''}`} style={{ width, height: size }}>
      {/* Native img: Next image optimizer is off; skip the extra wrapper for faster first paint. */}
      <img
        src={src}
        alt={alt}
        width={width}
        height={size}
        decoding="async"
        draggable={false}
        style={{ width: '100%', height: '100%', objectFit: 'contain', objectPosition: 'center bottom', display: 'block' }}
      />
    </span>
  );
}

export function GariIcon({ size = 48, className }: IconProps) {
  return <ServiceImg src={SRC.gari} size={size} className={className} alt="گاری چهارچرخ" />;
}

export function HandCartIcon({ size = 48, className }: IconProps) {
  return <ServiceImg src={SRC.handCart} size={size} className={className} alt="چرخ‌دستی" />;
}

export function DollyIcon({ size = 48, className }: IconProps) {
  return <ServiceImg src={SRC.dolly} size={size} className={className} alt="دوچرخه" />;
}

export function WalkIcon({ size = 48, className }: IconProps) {
  return <ServiceImg src={SRC.walk} size={size} className={className} alt="پیاده" />;
}

export type TierVisual = 'gari' | 'hand_cart' | 'dolly' | 'walk' | 'four_wheel' | 'two_wheel' | 'on_foot';

export function TierIcon({ tier, size = 48, className }: { tier: TierVisual } & IconProps) {
  if (tier === 'gari' || tier === 'four_wheel') {
    return <GariIcon size={size} className={className} />;
  }
  if (tier === 'hand_cart') {
    return <HandCartIcon size={size} className={className} />;
  }
  if (tier === 'dolly' || tier === 'two_wheel') {
    return <DollyIcon size={size} className={className} />;
  }
  return <WalkIcon size={size} className={className} />;
}

export default TierIcon;
