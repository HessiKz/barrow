'use client';

import { useRouter } from '@/lib/motion/navigation';
import { useEffect, useState } from 'react';
import { courierRegShellCss } from '@/components/courier/CourierRegisterShell';

export default function KycPending() {
  const router = useRouter();
  const [submittedAt, setSubmittedAt] = useState('—');
  const [docs, setDocs] = useState('کارت ملی · سلفی');

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch('/api/courier/profile');
        if (!res.ok) return;
        const p = await res.json();
        if (p.kycStatus === 'approved') {
          router.replace('/courier');
          return;
        }
        if (p.kycStatus === 'rejected') {
          router.replace('/courier/kyc/rejected');
          return;
        }
        if (p.updatedAt || p.createdAt) {
          const d = new Date(p.updatedAt || p.createdAt);
          setSubmittedAt(
            d.toLocaleDateString('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' })
          );
        }
        const parts = ['مدارک هویتی'];
        if (p.selfiePhotoUrl && p.selfiePhotoUrl !== 'draft') parts.push('تصویر کاربری');
        if (p.livenessVideoUrl) parts.push('ویدئو');
        setDocs(parts.join(' · '));
      } catch {
        /* ignore */
      }
    })();
  }, [router]);

  return (
    <main className="bx-creg" dir="rtl">
      <header className="bx-creg-top">
        <button type="button" className="bx-creg-back" onClick={() => router.push('/courier-login')} aria-label="بازگشت">
          ‹
        </button>
        <span>وضعیت احراز هویت</span>
        <span style={{ width: 36 }} />
      </header>

      <div className="bx-creg-body" style={{ textAlign: 'center', paddingTop: 28 }}>
        <div className="bx-kyc-circle">
          <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#f8fcff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 3h12" />
            <path d="M6 21h12" />
            <path d="M6 3c0 5 3 5 6 9 3-4 6-4 6-9" />
            <path d="M6 21c0 -5 3 -5 6 -9 3 4 6 4 6 9" />
            <path d="M11 16h2" />
          </svg>
        </div>
        <h1 className="bx-creg-title">در حال بررسی</h1>
        <p className="bx-creg-lead">مدارک شما در حال بررسی است. این پروسه حداکثر ۴۸ ساعت طول می‌کشد.</p>

        <div className="bx-status-card">
          <div className="bx-status-row">
            <span>تاریخ ارسال</span>
            <b>{submittedAt}</b>
          </div>
          <div className="bx-status-row">
            <span>مدارک ارسالی</span>
            <b>{docs}</b>
          </div>
          <div className="bx-status-row">
            <span>زمان تخمینی</span>
            <b>۴۸ ساعت</b>
          </div>
          <div className="bx-status-row">
            <span>وضعیت</span>
            <span className="bx-badge">در صف بررسی</span>
          </div>
        </div>

        <div className="bx-creg-card" style={{ textAlign: 'right' }}>
          در صورت رد شدن، می‌توانید مدارک را مجدداً بارگذاری کنید. بررسی مدارک در پس‌زمینه ادامه دارد.
        </div>

        <button type="button" className="bx-auth-cta" onClick={() => router.push('/courier')}>
          ورود موقت به داشبورد
        </button>
        <button type="button" className="bx-outline-btn" onClick={() => router.push('/courier-login')}>
          بازگشت به ورود
        </button>
      </div>

      <style>{`
        ${courierRegShellCss}
        .bx-kyc-circle {
          width: 88px; height: 88px; border-radius: 50%; background: var(--accent-600);
          display: flex; align-items: center; justify-content: center; margin: 0 auto 14px;
          animation: bx-pulse 2.2s ease-in-out infinite;
        }
        @keyframes bx-pulse {
          0%, 100% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--accent-600) 35%, transparent); }
          50% { box-shadow: 0 0 0 14px color-mix(in srgb, var(--accent-600) 0%, transparent); }
        }
        .bx-status-card {
          background: var(--cream-100); border: 1px solid var(--cream-200); border-radius: 14px;
          padding: 14px 16px; margin: 8px 0 14px; text-align: right;
        }
        .bx-status-row {
          display: flex; justify-content: space-between; align-items: center;
          padding: 8px 0; font-size: 0.84rem; gap: 12px;
          border-bottom: 1px solid var(--cream-200);
        }
        .bx-status-row:last-child { border-bottom: none; }
        .bx-status-row span:first-child { color: var(--ink-500); font-weight: 500; }
        .bx-status-row b { color: var(--ink-900); font-weight: 800; }
        .bx-badge {
          display: inline-block; padding: 3px 10px; border-radius: 6px; font-size: 0.65rem;
          font-weight: 700; background: var(--accent-600); color: var(--cream-50);
        }
        .bx-outline-btn {
          width: 100%; padding: 14px; margin-top: 8px; background: var(--cream-50);
          color: var(--ink-900); border: 1px solid var(--accent-600); font-size: 0.9rem;
          font-weight: 700; border-radius: 10px; cursor: pointer; font-family: inherit;
        }
      `}</style>
    </main>
  );
}
