'use client';

import { useEffect, useRef } from 'react';

export function KycPlaybackVideo({
  src,
  className,
}: {
  src: string;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.pause();
    el.srcObject = null;
    el.src = src;
    el.load();
    return () => {
      el.pause();
      el.removeAttribute('src');
      el.srcObject = null;
      el.load();
    };
  }, [src]);

  return (
    <video
      ref={ref}
      className={className}
      controls
      playsInline
      preload="metadata"
      controlsList="nodownload"
    />
  );
}
