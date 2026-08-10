'use client';

import Image from 'next/image';
import type { SVGProps } from 'react';
import { useEffect, useState } from 'react';

type IconProps = { size?: number; className?: string } & Omit<SVGProps<SVGSVGElement>, 'width' | 'height'>;

const SRC = {
  four_wheel: '/icons/services/gari-v2.webp',
  two_wheel: '/icons/services/bike.webp',
  on_foot: '/icons/services/walk.webp',
  gari: '/icons/services/gari-v2.webp',
  handCart: '/icons/services/hand-cart-v2.webp',
  dolly: '/icons/services/bike.webp',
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
  return (
    <svg
      width={Math.round(size * 1.14)}
      height={Math.round(size * 1.14)}
      viewBox="0 0 64 64"
      className={className}
      role="img"
      aria-label="گاری چهارچرخ"
      fill="none"
      stroke="var(--accent-600)"
      strokeWidth="3.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M8 31h36l4-18c.5-4.2 3.5-7 7.8-7H59" />
      <path d="M8 31 17 37h36" />
      <path d="M17 37h33" />
      <path d="M17 37c0 3.2-2.5 5.5-5.6 5.5" />
      <path d="M24 37c0 4.4 3.5 8 8 8s8-3.6 8-8" />
      <circle cx="16" cy="49" r="6.5" />
      <circle cx="47" cy="49" r="6.5" />
      <circle cx="32" cy="45.5" r="4.5" />
    </svg>
  );
}

export function HandCartIcon({ size = 48, className }: IconProps) {
  return (
    <svg
      width={Math.round(size * 1.18)}
      height={Math.round(size * 1.18)}
      viewBox="0 0 64 64"
      className={className}
      role="img"
      aria-label="چرخ‌دستی"
      fill="none"
      stroke="var(--accent-600)"
      strokeWidth="3.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M30 8h6c3 0 5 2.3 5 5.2v36.3l12.5 5.2L40 61H28.5V16.5c0-3.7-2.4-6.7-5.7-8" />
      <path d="M40 8h5.5c3.1 0 5.5 2.5 5.5 5.6v35.8L60 53" />
      <path d="M29 61h11" />
      <circle cx="18" cy="54" r="7" />
      <path d="M25 51.5 29 50" />
    </svg>
  );
}

export function DollyIcon({ size = 48, className }: IconProps) {
  const rendered = Math.round(size * 1.18);
  return <ServiceImg src={themedSource(SRC.dolly, useSkyTheme())} size={rendered} className={className} alt="دوچرخه" />;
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
