'use client';

import { useLayoutEffect, useRef } from 'react';
import gsap from 'gsap';
import { toPersianDigits } from '@barrow/types';

export function UploadMeter({
  value,
  label,
  error,
}: {
  value: number;
  label: string;
  error?: string;
}) {
  const fillRef = useRef<HTMLSpanElement>(null);
  const clamped = Math.max(0, Math.min(100, value));
  const remaining = Math.max(0, 100 - clamped);

  useLayoutEffect(() => {
    const el = fillRef.current;
    if (!el) return;
    gsap.to(el, {
      width: `${clamped}%`,
      duration: 0.42,
      ease: 'power3.out',
      overwrite: true,
    });
  }, [clamped]);

  return (
    <div className={`bx-upmeter${error ? ' is-err' : ''}${clamped >= 100 && !error ? ' is-done' : ''}`}>
      <div className="bx-upmeter-row">
        <span className="bx-upmeter-label">{error || label}</span>
        <span className="bx-upmeter-pct">
          {error ? '—' : `${toPersianDigits(String(Math.round(clamped)))}٪`}
        </span>
      </div>
      <div className="bx-upmeter-track" aria-hidden>
        <span ref={fillRef} className="bx-upmeter-fill" />
        <span className="bx-upmeter-sheen" />
      </div>
      {!error ? (
        <div className="bx-upmeter-rest">
          {clamped >= 100 ? 'ارسال کامل شد' : `${toPersianDigits(String(Math.round(remaining)))}٪ مانده`}
        </div>
      ) : null}
      <style>{meterCss}</style>
    </div>
  );
}

const meterCss = `
  .bx-upmeter { margin-top: 10px; }
  .bx-upmeter-row { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; }
  .bx-upmeter-label { font-size: .72rem; font-weight: 800; color: var(--ink-700); line-height: 1.45; }
  .bx-upmeter.is-err .bx-upmeter-label { color: var(--danger); }
  .bx-upmeter-pct { font-size: .72rem; font-weight: 900; color: var(--accent-600); flex-shrink: 0; }
  .bx-upmeter-track {
    position: relative; margin-top: 6px; height: 8px; border-radius: 99px;
    background: color-mix(in srgb, var(--accent-600) 10%, var(--cream-200));
    overflow: hidden;
  }
  .bx-upmeter-fill {
    display: block; height: 100%; width: 0;
    border-radius: inherit;
    background: linear-gradient(90deg, var(--accent-500), var(--accent-600));
    box-shadow: 0 0 12px color-mix(in srgb, var(--accent-600) 45%, transparent);
  }
  .bx-upmeter.is-done .bx-upmeter-fill {
    background: linear-gradient(90deg, #4A7C59, #3d6a4c);
  }
  .bx-upmeter.is-err .bx-upmeter-fill {
    background: color-mix(in srgb, var(--danger) 80%, #fff);
    width: 100% !important;
  }
  .bx-upmeter-sheen {
    position: absolute; inset: 0;
    background: linear-gradient(110deg, transparent 30%, rgba(255,255,255,.45) 50%, transparent 70%);
    transform: translateX(-120%);
    animation: bxUpSheen 1.6s ease-in-out infinite;
    pointer-events: none;
  }
  .bx-upmeter.is-done .bx-upmeter-sheen, .bx-upmeter.is-err .bx-upmeter-sheen { animation: none; opacity: 0; }
  @keyframes bxUpSheen { 100% { transform: translateX(120%); } }
  .bx-upmeter-rest { margin-top: 4px; font-size: .62rem; font-weight: 700; color: var(--ink-500); }
`;
