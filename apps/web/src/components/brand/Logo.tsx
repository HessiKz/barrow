'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';

interface LogoProps { size?: number; className?: string; variant?: 'ink' | 'white' }

export function Logo({ size = 32, className, variant = 'ink' }: LogoProps) {
  const [theme, setTheme] = useState('orange');

  useEffect(() => {
    const updateTheme = () => setTheme(document.documentElement.dataset.colorTheme ?? 'orange');
    updateTheme();
    window.addEventListener('barrow-theme-change', updateTheme);
    return () => window.removeEventListener('barrow-theme-change', updateTheme);
  }, []);

  return (
    <Image
      src={theme === 'sky' ? '/icons/logo-original-transparent-sky.webp' : '/icons/logo-original-transparent.webp'}
      width={size}
      height={size}
      alt="بارو"
      className={className}
      style={{
        flexShrink: 0,
        filter: variant === 'white' ? 'brightness(0) invert(1)' : 'none',
      }}
      priority
    />
  );
}

export default Logo;
