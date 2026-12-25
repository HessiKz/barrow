'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

/**
 * The first letter always shows. The photo lies over it once it has really loaded,
 * and stays hidden if it fails, so the circle is never empty.
 */
export function Avatar({
  name,
  src,
  size = 44,
  tone = 'sky',
  className,
}: {
  /** white for use on the sky field. */
  tone?: 'sky' | 'white';
  name?: string | null;
  src?: string | null;
  size?: number;
  className?: string;
}) {
  // Kept per URL: a new photo starts from nothing, with no reset in an effect.
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const img = useRef<HTMLImageElement>(null);
  // An image that finished (or failed) before the page became interactive sends no event.
  useEffect(() => {
    const el = img.current;
    if (!src || !el?.complete) return;
    if (el.naturalWidth > 0) setLoadedSrc(src);
    else setFailedSrc(src);
  }, [src]);
  const initial = (name ?? '').trim().slice(0, 1) || '؟';
  const hasPhoto = Boolean(src) && failedSrc !== src;
  const shown = Boolean(src) && loadedSrc === src;
  return (
    <span className={cn('ui-avatar', tone === 'white' && 'ui-avatar--white', className)} style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}>
      {/* The name is announced once, by the initial; the photo is decoration. */}
      <span role="img" aria-label={name ?? 'بدون نام'}>
        {initial}
      </span>
      {hasPhoto ? (
        <img
          key={src ?? undefined}
          ref={img}
          src={src ?? undefined}
          alt=""
          aria-hidden="true"
          width={size}
          height={size}
          className={shown ? 'is-loaded' : undefined}
          onLoad={() => src && setLoadedSrc(src)}
          onError={() => src && setFailedSrc(src)}
        />
      ) : null}
    </span>
  );
}
