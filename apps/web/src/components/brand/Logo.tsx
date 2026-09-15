'use client';

import Image from 'next/image';

interface LogoProps {
  size?: number;
  className?: string;
  variant?: 'ink' | 'white';
}

export function Logo({ size = 32, className, variant = 'ink' }: LogoProps) {
  return (
    <Image
      src="/icons/logo-mark.webp"
      width={size}
      height={size}
      alt="بارو"
      className={className}
      style={{
        flexShrink: 0,
        borderRadius: '22%',
        overflow: 'hidden',
        filter: variant === 'white' ? 'brightness(0) invert(1)' : 'none',
      }}
      priority
    />
  );
}

export default Logo;
