'use client';

import { useRouter } from '@/lib/motion/navigation';
import { useEffect, useState } from 'react';
import { courierRegShellCss } from '@/components/courier/CourierRegisterShell';

export default function KycRejected() {
  const router = useRouter();
  const [reason, setReason] = useState('مدارک ارسالی قابل تأیید نبود. لطفاً با کیفیت بالاتر مجدداً بارگذاری کنید.');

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
        if (p.kycStatus === 'pending' && p.registrationComplete) {
          router.replace('/courier/kyc/pending');
          return;
        }
        if (p.rejectionReason) setReason(p.rejectionReason);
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
        <div className="bx-kyc-circle danger">
          <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#FDFCF8">
            <circle cx="12" cy="12" r="9" strokeWidth="1.6" />
            <line x1="6" y1="6" x2="18" y2="18" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
        </div>
        <span className="bx-pill">رد شد</span>
        <h1 className="bx-creg-title">مدارک شما رد شد</h1>
        <p className="bx-creg-lead">به دلیل زیر درخواست شما لغو شد:</p>

        <div className="bx-reject-card">
          <div className="bx-reject-label">علت رد شدن</div>
          <p>{reason}</p>
        </div>

        <button type="button" className="bx-auth-cta" onClick={() => router.push('/courier/register/kyc')}>
          شروع مجدد ثبت‌نام ←
        </button>
        <p className="bx-creg-hint">پس از بارگذاری مجدد، درخواست شما دوباره بررسی می‌شود.</p>
      </div>

      <style>{`
        ${courierRegShellCss}
        .bx-kyc-circle {
          width: 88px; height: 88px; border-radius: 50%; background: var(--accent-600);
          display: flex; align-items: center; justify-content: center; margin: 0 auto 12px;
        }
        .bx-kyc-circle.danger { background: var(--danger); }
        .bx-pill {
          display: inline-block; padding: 3px 12px; border-radius: 999px; font-size: 0.7rem;
          font-weight: 700; background: rgba(160,69,69,0.15); color: var(--danger); margin-bottom: 10px;
        }
        .bx-reject-card {
          background: var(--cream-100); border: 1px solid var(--danger);
          border-inline-start: 4px solid var(--danger); border-radius: 12px;
          padding: 16px; margin: 0 0 18px; text-align: right;
        }
        .bx-reject-label {
          font-weight: 800; color: var(--danger); margin-bottom: 6px; font-size: 0.78rem; letter-spacing: 0.04em;
        }
        .bx-reject-card p { margin: 0; font-size: 0.84rem; color: var(--ink-700); line-height: 1.6; }
      `}</style>
    </main>
  );
}
