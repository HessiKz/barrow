'use client';

import Image from 'next/image';
import type { SVGProps } from 'react';
import { useEffect, useState } from 'react';

type IconProps = { size?: number; className?: string } & Omit<SVGProps<SVGSVGElement>, 'width' | 'height'>;

const SRC = {
  four_wheel: '/icons/services/gari-v2.webp',
  two_wheel: '/icons/services/gari-two-wheel.webp',
  on_foot: '/icons/services/walk.webp',
  gari: '/icons/services/gari-v2.webp',
  handCart: '/icons/services/hand-cart-v2.webp',
  dolly: '/icons/services/gari-two-wheel.webp',
  walk: '/icons/services/walk.webp',
} as const;

function useSkyTheme() {
  const [sky, setSky] = useState(false);

  useEffect(() => {
    const updateTheme = () => setSky(document.documentElement.dataset.colorTheme === 'sky');
    updateTheme();
    window.addEventListener('barrow-theme-change', updateTheme);
    return () => window.removeEventListener('barrow-theme-change', updateTheme);
  }, []);

  return sky;
}

function themedSource(source: string, sky: boolean) {
  return sky ? source.replace('.webp', '-sky.webp') : source;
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
  const rendered = Math.round(size * 1.42);
  return <ServiceImg src={themedSource(SRC.gari, useSkyTheme())} size={rendered} className={className} alt="گاری چهارچرخ" />;
}

export function HandCartIcon({ size = 48, className }: IconProps) {
  const rendered = Math.round(size * 1.5);
  return <ServiceImg src={themedSource(SRC.handCart, useSkyTheme())} size={rendered} className={className} alt="چرخ‌دستی" />;
}

export function DollyIcon({ size = 48, className }: IconProps) {
  const rendered = Math.round(size * 1.18);
  return <ServiceImg src={themedSource(SRC.dolly, useSkyTheme())} size={rendered} className={className} alt="گاری دوچرخ" />;
}

export function WalkIcon({ size = 48, className }: IconProps) {
  const rendered = Math.round(size * 1.2);
  return <ServiceImg src={themedSource(SRC.walk, useSkyTheme())} size={rendered} className={className} alt="پیاده" />;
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
