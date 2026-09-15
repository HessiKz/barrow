'use client';

import Image from 'next/image';

interface LogoProps {
  size?: number;
  className?: string;
  variant?: 'ink' | 'white';
}

export function Logo({ size = 32, className, variant = 'ink' }: LogoProps) {
  return (
    <span
      className={className}
      style={{
        display: 'inline-flex',
        width: size,
        height: size,
        borderRadius: '32%',
        overflow: 'hidden',
        flexShrink: 0,
        lineHeight: 0,
      }}
    >
      <Image
        src="/icons/logo-mark.webp"
        width={size}
        height={size}
        alt="بارو"
        style={{
          width: size,
          height: size,
          objectFit: 'cover',
          filter: variant === 'white' ? 'brightness(0) invert(1)' : 'none',
        }}
        priority
      />
    </span>
  );
}

export default Logo;
