'use client';

import Image from 'next/image';

interface LogoProps {
  size?: number;
  className?: string;
  variant?: 'ink' | 'white';
  /** CSS white squircle behind the transparent mark. Default on for the ink mark. */
  tile?: boolean;
}

export function Logo({ size = 32, className, variant = 'ink', tile }: LogoProps) {
  const showTile = variant === 'ink' && (tile ?? true);
  const inner = Math.round(size * (showTile ? 0.72 : 1));
  return (
    <span
      className={['adl-logo', showTile ? 'adl-logo-tile' : '', className].filter(Boolean).join(' ')}
      style={{ width: size, height: size }}
    >
      <Image
        src="/icons/logo-mark.webp"
        width={inner}
        height={inner}
        alt="بارو"
        style={{
          width: inner,
          height: inner,
          objectFit: 'contain',
          filter: variant === 'white' ? 'brightness(0) invert(1)' : 'none',
        }}
        priority
      />
    </span>
  );
}

export default Logo;
