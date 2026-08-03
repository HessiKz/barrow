'use client';

import Image from 'next/image';
import type { SVGProps } from 'react';

type IconProps = { size?: number; className?: string } & Omit<SVGProps<SVGSVGElement>, 'width' | 'height'>;

const SRC = {
  four_wheel: '/icons/services/gari.png',
  two_wheel: '/icons/services/bike.png',
  on_foot: '/icons/services/walk.png',
  gari: '/icons/services/gari.png',
  dolly: '/icons/services/bike.png',
  walk: '/icons/services/walk.png',
} as const;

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
    <Image
      src={src}
      alt={alt}
      width={size}
      height={size}
      className={className}
      style={{ objectFit: 'contain', display: 'block' }}
      priority={false}
    />
  );
}

export function GariIcon({ size = 48, className }: IconProps) {
  return <ServiceImg src={SRC.gari} size={size} className={className} alt="گاری" />;
}

export function DollyIcon({ size = 48, className }: IconProps) {
  return <ServiceImg src={SRC.dolly} size={size} className={className} alt="دوچرخه" />;
}

export function WalkIcon({ size = 48, className }: IconProps) {
  return <ServiceImg src={SRC.walk} size={size} className={className} alt="پیاده" />;
}

export type TierVisual = 'gari' | 'dolly' | 'walk' | 'four_wheel' | 'two_wheel' | 'on_foot';

export function TierIcon({ tier, size = 48, className }: { tier: TierVisual } & IconProps) {
  const src = SRC[tier] ?? SRC.walk;
  const alt =
    tier === 'gari' || tier === 'four_wheel'
      ? 'گاری'
      : tier === 'dolly' || tier === 'two_wheel'
        ? 'دوچرخه'
        : 'پیاده';
  return <ServiceImg src={src} size={size} className={className} alt={alt} />;
}

export default TierIcon;
