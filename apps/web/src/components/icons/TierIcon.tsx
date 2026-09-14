'use client';

import type { SVGProps } from 'react';

type IconProps = { size?: number; className?: string } & Omit<SVGProps<SVGSVGElement>, 'width' | 'height'>;

const SRC = {
  gari: '/icons/services/gari-v2.webp',
  handCart: '/icons/services/gari-two-wheel.webp',
  dolly: '/icons/services/bike.webp',
  walk: '/icons/services/walk.webp',
} as const;

/** App is sky-only; always use blue service art (avoids peach flash before hydrate). */
function themedSource(source: string) {
  return source.replace('.webp', '-sky.webp');
}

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
  return (
    <span className={`bx-tier-well${className ? ` ${className}` : ''}`} style={{ width: size, height: size }}>
      {/* Native img: Next image optimizer is off; skip the extra wrapper for faster first paint. */}
      <img
        src={src}
        alt={alt}
        width={size}
        height={size}
        decoding="async"
        draggable={false}
        style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
      />
    </span>
  );
}

export function GariIcon({ size = 48, className }: IconProps) {
  return <ServiceImg src={themedSource(SRC.gari)} size={size} className={className} alt="گاری چهارچرخ" />;
}

export function HandCartIcon({ size = 48, className }: IconProps) {
  return <ServiceImg src={themedSource(SRC.handCart)} size={size} className={className} alt="چرخ‌دستی" />;
}

export function DollyIcon({ size = 48, className }: IconProps) {
  return <ServiceImg src={themedSource(SRC.dolly)} size={size} className={className} alt="دوچرخه" />;
}

export function WalkIcon({ size = 48, className }: IconProps) {
  return <ServiceImg src={themedSource(SRC.walk)} size={size} className={className} alt="پیاده" />;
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
