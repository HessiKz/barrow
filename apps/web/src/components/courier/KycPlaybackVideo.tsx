'use client';

import { useState } from 'react';

/**
 * Plays a recorded KYC clip (liveness check) with native controls. If the file
 * cannot be played the place says so instead of showing an empty box.
 * Media is loaded from the same-origin proxy with no-store headers; nothing is cached here.
 */
export function KycPlaybackVideo({
  src,
  className,
}: {
  src: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  // A new src starts a fresh attempt.
  const [lastSrc, setLastSrc] = useState(src);
  if (lastSrc !== src) {
    setLastSrc(src);
    setFailed(false);
  }

  if (failed) {
    return (
      <div className={className} role="status">
        ویدئو پخش نشد. صفحه را تازه کنید و دوباره امتحان کنید.
      </div>
    );
  }

  return (
    <video
      key={src}
      className={className}
      src={src}
      controls
      playsInline
      preload="metadata"
      controlsList="nodownload"
      onError={() => setFailed(true)}
    />
  );
}
