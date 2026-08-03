'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Logo } from '@/components/brand/Logo';
import { GariIcon, DollyIcon, WalkIcon } from '@/components/icons/TierIcon';

const TIERS = [
  { key: 'four_wheel', label: 'گاری', Icon: GariIcon },
  { key: 'two_wheel', label: 'دوچرخه', Icon: DollyIcon },
  { key: 'on_foot', label: 'پیاده', Icon: WalkIcon },
] as const;

export default function CourierKycStep1() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [tier, setTier] = useState('two_wheel');
  const [error, setError] = useState('');

  const continueNext = async () => {
    if (name.trim().length < 3) {
      setError('نام و نام خانوادگی را وارد کنید');
      return;
    }
    if (!/^\d{10}$/.test(nationalId.replace(/[^\d]/g, ''))) {
      setError('کد ملی معتبر وارد کنید');
      return;
    }
    setError('');
    try {
      await fetch('/api/auth/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName: name.trim() }),
      });
    } catch {
      /* continue */
    }
    router.push('/courier/register/documents');
  };

  return (
    <main className="bx-reg" dir="rtl">
      <header className="bx-reg-top">
        <button type="button" className="bx-reg-back" onClick={() => router.back()} aria-label="بازگشت">
          ‹
        </button>
        <span>ثبت‌نام سفیر</span>
        <span style={{ width: 36 }} />
      </header>

      <div className="bx-reg-body">
        <div className="bx-reg-hero">
          <Logo size={48} />
          <div className="bx-reg-step">گام ۱ از ۳ · اطلاعات پایه</div>
          <h1>اطلاعات هویتی</h1>
          <p>برای تأیید هویت سفیر، مشخصات پایه را کامل کنید.</p>
        </div>

        {error ? <div className="bx-auth-error">{error}</div> : null}

        <label className="bx-auth-label" htmlFor="c-name">
          نام و نام خانوادگی
        </label>
        <input
          id="c-name"
          className="bx-auth-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="مثال: محمد رضایی"
        />

        <label className="bx-auth-label" htmlFor="c-nid" style={{ marginTop: 14 }}>
          کد ملی
        </label>
        <input
          id="c-nid"
          className="bx-auth-input"
          value={nationalId}
          onChange={(e) => setNationalId(e.target.value)}
          placeholder="۱۰ رقم"
          inputMode="numeric"
          style={{ direction: 'ltr', textAlign: 'left' }}
        />

        <div className="bx-auth-label" style={{ marginTop: 16 }}>
          نوع فعالیت
        </div>
        <div className="bx-reg-tiers">
          {TIERS.map(({ key, label, Icon }) => {
            const active = tier === key;
            return (
              <button
                key={key}
                type="button"
                className={`bx-reg-tier${active ? ' is-active' : ''}`}
                onClick={() => setTier(key)}
              >
                <Icon size={40} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
        <p className="bx-reg-hint">نوع فعالیت مشخص می‌کند کدام سفارش‌ها به شما نمایش داده شود.</p>

        <button type="button" className="bx-auth-cta" onClick={continueNext}>
          ادامه
        </button>
      </div>

      <style>{`
        .bx-reg { min-height:100dvh; max-width:430px; margin:0 auto; background:var(--cream-50); font-family:'Vazirmatn',sans-serif; }
        .bx-reg-top { display:flex; align-items:center; justify-content:space-between; padding:12px 16px; font-weight:800; border-bottom:1px solid var(--cream-200); }
        .bx-reg-back { width:36px; height:36px; border:none; border-radius:12px; background:var(--cream-100); color:var(--accent-600); font-size:1.5rem; cursor:pointer; }
        .bx-reg-body { padding:22px 20px 32px; }
        .bx-reg-hero { text-align:center; display:flex; flex-direction:column; align-items:center; gap:6px; margin-bottom:20px; }
        .bx-reg-step { font-size:0.74rem; font-weight:700; color:var(--accent-600); letter-spacing:0.04em; }
        .bx-reg-hero h1 { margin:4px 0 0; font-size:1.25rem; font-weight:900; }
        .bx-reg-hero p { margin:0; color:var(--ink-500); font-size:0.84rem; line-height:1.55; }
        .bx-reg-tiers { display:grid; grid-template-columns:repeat(3,1fr); gap:8px; margin-top:8px; }
        .bx-reg-tier { display:flex; flex-direction:column; align-items:center; gap:8px; padding:14px 8px; border-radius:16px; border:1.5px solid var(--cream-300); background:var(--cream-50); cursor:pointer; font-family:inherit; font-weight:800; font-size:0.8rem; color:var(--ink-700); }
        .bx-reg-tier img { filter: drop-shadow(0 0 0.6px #fff) drop-shadow(0 0 0.6px #fff) drop-shadow(0 0 1px #fff); }
        .bx-reg-tier.is-active { border-color:var(--accent-600); box-shadow:0 0 0 2px color-mix(in srgb, var(--accent-600) 25%, transparent); color:var(--accent-600); }
        .bx-reg-hint { margin:12px 0 18px; font-size:0.74rem; color:var(--ink-500); line-height:1.55; }
      `}</style>
    </main>
  );
}
