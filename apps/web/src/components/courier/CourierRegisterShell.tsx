'use client';

type Step = 1 | 2 | 3;

export function CourierRegisterStepper({ current }: { current: Step }) {
  const steps = [
    { n: 1 as const, label: 'اطلاعات\nپایه' },
    { n: 2 as const, label: 'بارگذاری\nمدارک' },
    { n: 3 as const, label: 'قوانین\nو پذیرش' },
  ];

  return (
    <div className={`bx-cstep bar-${current === 1 ? '0' : current === 2 ? '50' : '100'}`}>
      {steps.map((s) => {
        const done = current > s.n;
        const active = current === s.n;
        return (
          <div key={s.n} className={`bx-cstep-item${done ? ' is-done' : ''}${active ? ' is-current' : ''}`}>
            <div className="bx-cstep-dot">{done ? '✓' : s.n}</div>
            <div className="bx-cstep-label">{s.label}</div>
          </div>
        );
      })}
      <style>{`
        .bx-cstep {
          display: flex;
          justify-content: space-between;
          position: relative;
          padding: 0 4px;
          margin-bottom: 22px;
        }
        .bx-cstep::before {
          content: '';
          position: absolute;
          top: 9px;
          left: 4px;
          right: 4px;
          height: 2px;
          background: var(--cream-200);
          z-index: 0;
        }
        .bx-cstep::after {
          content: '';
          position: absolute;
          top: 9px;
          right: 4px;
          height: 2px;
          background: var(--accent-600);
          z-index: 1;
          width: 0;
          transition: width 0.35s ease;
        }
        .bx-cstep.bar-50::after { width: 50%; }
        .bx-cstep.bar-100::after { width: 100%; }
        .bx-cstep-item {
          position: relative;
          z-index: 2;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 6px;
          flex: 1;
        }
        .bx-cstep-dot {
          width: 20px;
          height: 20px;
          border-radius: 5px;
          background: var(--cream-200);
          color: var(--ink-500);
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 0.62rem;
          font-weight: 800;
        }
        .bx-cstep-item.is-done .bx-cstep-dot,
        .bx-cstep-item.is-current .bx-cstep-dot {
          background: var(--accent-600);
          color: var(--cream-50);
        }
        .bx-cstep-label {
          font-size: 0.62rem;
          font-weight: 600;
          color: var(--ink-500);
          text-align: center;
          white-space: pre-line;
          line-height: 1.25;
        }
        .bx-cstep-item.is-current .bx-cstep-label {
          color: var(--accent-600);
          font-weight: 800;
        }
      `}</style>
    </div>
  );
}

export const courierRegShellCss = `
  .bx-creg {
    min-height: 100dvh;
    max-width: 430px;
    margin: 0 auto;
    background:
      radial-gradient(ellipse 120% 60% at 100% -10%, color-mix(in srgb, var(--accent-600) 16%, transparent), transparent 55%),
      radial-gradient(ellipse 90% 50% at -20% 30%, color-mix(in srgb, var(--accent-400) 18%, transparent), transparent 50%),
      var(--cream-50);
    font-family: 'Vazirmatn', sans-serif;
    color: var(--ink-900);
  }
  .bx-creg-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: calc(12px + env(safe-area-inset-top, 0px)) 16px 12px;
    font-weight: 800;
    border-bottom: 1px solid var(--cream-200);
    background: color-mix(in srgb, var(--cream-50) 88%, transparent);
    backdrop-filter: blur(8px);
    position: sticky;
    top: 0;
    z-index: 5;
  }
  .bx-creg-back {
    width: 36px;
    height: 36px;
    border: none;
    border-radius: 12px;
    background: var(--cream-100);
    color: var(--accent-600);
    font-size: 1.5rem;
    cursor: pointer;
    line-height: 1;
  }
  .bx-creg-body { padding: 18px 20px calc(40px + env(safe-area-inset-bottom, 0px)); }
  .bx-creg-kicker {
    display: block;
    text-align: center;
    font-size: 0.74rem;
    font-weight: 700;
    color: var(--accent-600);
    letter-spacing: 0.06em;
    margin-bottom: 14px;
  }
  .bx-creg-title {
    margin: 0 0 6px;
    font-size: 1.28rem;
    font-weight: 900;
    letter-spacing: -0.02em;
  }
  .bx-creg-lead {
    margin: 0 0 18px;
    color: var(--ink-500);
    font-size: 0.84rem;
    line-height: 1.6;
  }
  .bx-creg-hint {
    margin: 12px 0 0;
    font-size: 0.74rem;
    color: var(--ink-500);
    line-height: 1.55;
  }
  .bx-creg-card {
    padding: 14px 16px;
    border-radius: 14px;
    background: var(--cream-100);
    border: 1px solid var(--cream-200);
    border-inline-start: 3px solid var(--accent-500);
    font-size: 0.78rem;
    color: var(--ink-700);
    line-height: 1.55;
    margin: 14px 0;
  }
`;
