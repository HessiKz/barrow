'use client';

export function MapSkeleton({ label = 'در حال آماده‌سازی نقشه' }: { label?: string }) {
  return (
    <div className="bx-map-skel" role="status" aria-live="polite" aria-busy="true">
      <div className="bx-map-skel-grid" aria-hidden />
      <div className="bx-map-skel-pulse" aria-hidden />
      <span className="bx-map-skel-label">{label}</span>
      <style>{`
        .bx-map-skel {
          position: absolute;
          inset: 0;
          z-index: 4;
          overflow: hidden;
          display: grid;
          place-items: center;
          background:
            radial-gradient(ellipse 70% 50% at 30% 28%, color-mix(in srgb, var(--accent-400) 18%, transparent), transparent 62%),
            var(--cream-100, #eff8ff);
          font-family: 'Vazirmatn', Tahoma, sans-serif;
        }
        .bx-map-skel-grid {
          position: absolute;
          inset: -20%;
          background:
            repeating-linear-gradient(
              90deg,
              transparent 0 46px,
              color-mix(in srgb, var(--ink-900) 6%, transparent) 46px 47px
            ),
            repeating-linear-gradient(
              0deg,
              transparent 0 38px,
              color-mix(in srgb, var(--ink-900) 5%, transparent) 38px 39px
            ),
            repeating-linear-gradient(
              18deg,
              transparent 0 92px,
              color-mix(in srgb, var(--accent-600) 10%, transparent) 92px 94px
            );
          opacity: 0.7;
          transform: translate3d(0, 0, 0);
          animation: bxMapDrift 18s linear infinite;
        }
        .bx-map-skel-pulse {
          width: 10px;
          height: 10px;
          border-radius: 50%;
          background: var(--accent-600, #1677bb);
          box-shadow: 0 0 0 0 color-mix(in srgb, var(--accent-600) 45%, transparent);
          animation: bxMapDot 1.6s ease-out infinite;
          z-index: 1;
        }
        .bx-map-skel-label {
          position: absolute;
          bottom: calc(18px + env(safe-area-inset-bottom, 0px));
          padding: 6px 12px;
          border-radius: 999px;
          background: color-mix(in srgb, var(--cream-50) 88%, transparent);
          color: var(--ink-700, #254c67);
          font-size: 0.72rem;
          font-weight: 700;
          letter-spacing: 0.01em;
          box-shadow: 0 6px 18px color-mix(in srgb, var(--ink-900) 8%, transparent);
        }
        @keyframes bxMapDrift {
          from { transform: translate3d(0, 0, 0); }
          to { transform: translate3d(-36px, -24px, 0); }
        }
        @keyframes bxMapDot {
          0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--accent-600) 40%, transparent); }
          100% { box-shadow: 0 0 0 14px transparent; }
        }
      `}</style>
    </div>
  );
}

export default MapSkeleton;
