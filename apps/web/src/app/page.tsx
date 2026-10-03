'use client';

import { useEffect, useState } from 'react';
import { Logo } from '@/components/brand/Logo';
import { GariIcon, HandCartIcon, DollyIcon, WalkIcon } from '@/components/icons/TierIcon';
import { PageTransition } from '@/components/motion/PageTransition';
import { TransitionLink } from '@/components/motion/TransitionLink';
import { useLoginModal } from '@/components/auth/LoginModal';

export default function LandingPage() {
  const [ready, setReady] = useState(false);
  const { openLogin } = useLoginModal();
  useEffect(() => setReady(true), []);

  return (
    <PageTransition>
    <div className={`bx-landing${ready ? ' is-ready' : ''}`} dir="rtl">
      <div className="bx-landing-inner">
        <div className="bx-landing-brand">
          <Logo size={144} />
          <h1>بارو</h1>
          <p>ارسال بار با سفیر پیاده، دوچرخه، چرخ‌دستی و گاری</p>
        </div>

        <div className="bx-service-grid" style={{ marginBottom: 22 }}>
          <div className="bx-service">
            <span className="bx-service-icon"><GariIcon size={48} /></span>
            گاری
          </div>
          <div className="bx-service">
            <span className="bx-service-icon"><HandCartIcon size={48} /></span>
            چرخ‌دستی
          </div>
          <div className="bx-service">
            <span className="bx-service-icon"><DollyIcon size={48} /></span>
            دوچرخه
          </div>
          <div className="bx-service">
            <span className="bx-service-icon"><WalkIcon size={48} /></span>
            پیاده
          </div>
        </div>

        <TransitionLink href="/order" className="bx-btn">
          ارسال بار
        </TransitionLink>
        <button type="button" className="bx-btn bx-btn-ghost" style={{ marginTop: 10, width: '100%' }} onClick={openLogin}>
          ورود فرستنده
        </button>
        <TransitionLink href="/courier-login" className="bx-btn bx-btn-ghost" style={{ marginTop: 10 }}>
          ورود سفیر
        </TransitionLink>
        <p className="bx-landing-foot">
          بدون ورود هم می‌توانید مسیر و قیمت را ببینید. برای ثبت سفارش وارد شوید.
        </p>
      </div>

      <style>{`
        .bx-landing {
          min-height: 100dvh;
          max-width: 430px;
          margin: 0 auto;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 28px 20px calc(28px + env(safe-area-inset-bottom, 0px));
          font-family: 'Vazirmatn', sans-serif;
          background:
            radial-gradient(ellipse 90% 55% at 50% -10%, color-mix(in srgb, var(--accent-600) 16%, transparent), transparent 60%),
            linear-gradient(180deg, var(--cream-200) 0%, var(--cream-100) 45%, var(--cream-50) 100%);
        }
        .bx-landing-inner {
          width: 100%;
          opacity: 0;
          transform: translateY(14px);
          transition: opacity 0.45s ease, transform 0.55s cubic-bezier(0.22,1,0.36,1);
        }
        .bx-landing.is-ready .bx-landing-inner {
          opacity: 1;
          transform: translateY(0);
        }
        .bx-landing-brand {
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          margin-bottom: 22px;
        }
        .bx-landing-brand h1 {
          margin: 10px 0 8px;
          font-size: 2.35rem;
          font-weight: 900;
          color: var(--accent-600);
          letter-spacing: -0.03em;
          line-height: 1;
        }
        .bx-landing-brand p {
          margin: 0;
          color: var(--ink-500);
          font-size: 0.9rem;
          font-weight: 600;
          line-height: 1.55;
          max-width: 18rem;
        }
        .bx-landing-foot {
          margin: 18px 0 0;
          text-align: center;
          font-size: 0.78rem;
          color: var(--ink-500);
          font-weight: 500;
          line-height: 1.6;
        }
        .bx-landing-foot a {
          color: var(--accent-600);
          font-weight: 700;
          text-decoration: none;
        }
      `}</style>
    </div>
    </PageTransition>
  );
}
