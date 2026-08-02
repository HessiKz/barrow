'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Logo } from '@/components/brand/Logo';
import { GariIcon, DollyIcon, WalkIcon } from '@/components/icons/TierIcon';

export default function LandingPage() {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  return (
    <div className={`bx-landing${ready ? ' is-ready' : ''}`} dir="rtl">
      <div className="bx-landing-map" aria-hidden />
      <div className="bx-landing-sheet">
        <div className="bx-landing-handle" />
        <div className="bx-landing-brand">
          <Logo size={56} />
          <h1>بارو</h1>
          <p>ارسال بار با پیک پیاده، دوچرخ و گاری</p>
        </div>

        <div className="bx-service-grid" style={{ marginBottom: 18 }}>
          <div className="bx-service">
            <span className="bx-service-icon"><GariIcon size={26} /></span>
            گاری
          </div>
          <div className="bx-service">
            <span className="bx-service-icon"><DollyIcon size={26} /></span>
            دوچرخ
          </div>
          <div className="bx-service">
            <span className="bx-service-icon"><WalkIcon size={26} /></span>
            پیاده
          </div>
        </div>

        <Link href="/login" className="bx-btn">
          ورود و ارسال بار
        </Link>
        <Link href="/courier-login" className="bx-btn bx-btn-ghost" style={{ marginTop: 10 }}>
          ورود پیکان
        </Link>
      </div>

      <style>{`
        .bx-landing {
          position: relative;
          min-height: 100dvh;
          max-width: 420px;
          margin: 0 auto;
          overflow: hidden;
          font-family: 'Vazirmatn', sans-serif;
          background: var(--cream-100);
        }
        .bx-landing-map {
          position: absolute;
          inset: 0 0 38% 0;
          background:
            radial-gradient(circle at 30% 40%, rgba(200,134,46,0.16), transparent 40%),
            radial-gradient(circle at 70% 30%, rgba(232,178,101,0.2), transparent 35%),
            repeating-linear-gradient(0deg, transparent, transparent 28px, rgba(237,227,196,0.55) 28px, rgba(237,227,196,0.55) 29px),
            repeating-linear-gradient(90deg, transparent, transparent 28px, rgba(237,227,196,0.55) 28px, rgba(237,227,196,0.55) 29px),
            #F5EFD9;
          opacity: 0;
          transform: scale(1.04);
          transition: opacity 0.7s ease, transform 0.9s cubic-bezier(0.22,1,0.36,1);
        }
        .bx-landing.is-ready .bx-landing-map { opacity: 1; transform: scale(1); }
        .bx-landing-sheet {
          position: absolute;
          inset-inline: 0;
          bottom: 0;
          border-radius: 28px 28px 0 0;
          background: var(--cream-50);
          box-shadow: 0 -16px 40px rgba(44,36,24,0.14);
          padding: 12px 20px calc(24px + env(safe-area-inset-bottom, 0px));
          transform: translateY(24px);
          opacity: 0;
          transition: transform 0.55s cubic-bezier(0.22,1,0.36,1), opacity 0.45s ease;
        }
        .bx-landing.is-ready .bx-landing-sheet { transform: translateY(0); opacity: 1; }
        .bx-landing-handle {
          width: 42px; height: 4px; border-radius: 999px;
          background: var(--cream-300); margin: 4px auto 16px;
        }
        .bx-landing-brand { text-align: center; margin-bottom: 18px; }
        .bx-landing-brand h1 {
          margin: 10px 0 4px; font-size: 2.2rem; font-weight: 900;
          color: var(--accent-600); letter-spacing: -0.03em;
        }
        .bx-landing-brand p {
          margin: 0; color: var(--ink-500); font-size: 0.88rem; font-weight: 600;
        }
      `}</style>
    </div>
  );
}
