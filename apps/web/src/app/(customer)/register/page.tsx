'use client';

import Link from 'next/link';
import { useRouter } from '@/lib/motion/navigation';
import { useState } from 'react';
import { Logo } from '@/components/brand/Logo';
import { ReferralCard } from '@/components/account/ReferralCard';

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const canSubmit = name.trim().length >= 3 && accepted && !loading;

  const handleRegister = async () => {
    if (!canSubmit) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName: name.trim() }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? 'ثبت‌نام انجام نشد');
        return;
      }
      try {
        const termsRes = await fetch('/api/terms?role=customer');
        if (termsRes.ok) {
          const terms = await termsRes.json();
          if (terms?.id) {
            await fetch('/api/terms', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ versionId: terms.id }),
            });
          }
        }
      } catch {
        /* optional */
      }
      router.push('/dashboard');
    } catch {
      setError('ارتباط با سرور برقرار نشد');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="bx-reg" dir="rtl">
      <header className="bx-reg-top">
        <button type="button" className="bx-reg-back" onClick={() => router.back()} aria-label="بازگشت">
          ‹
        </button>
        <span>ثبت‌نام فرستنده</span>
        <span style={{ width: 36 }} />
      </header>

      <div className="bx-reg-body">
        <div className="bx-reg-hero">
          <Logo size={104} />
          <h1>خوش آمدید</h1>
          <p>برای شروع ارسال مرسوله، پروفایل فرستنده را کامل کنید.</p>
        </div>

        {error ? <div className="bx-auth-error">{error}</div> : null}
        <ReferralCard />

        <label className="bx-auth-label" htmlFor="reg-name">
          نام و نام خانوادگی
        </label>
        <input
          id="reg-name"
          className="bx-auth-input"
          type="text"
          placeholder="مثال: علی رضایی"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
        />

        <div className="bx-reg-card">
          <div className="bx-reg-card-title">ضوابط و قوانین فرستندگان</div>
          <ul className="bx-reg-list">
            <li>استفاده از بارو به معنی پذیرش کامل قوانین است.</li>
            <li>قیمت بر اساس مسافت و وزن اعلامی محاسبه می‌شود.</li>
            <li>در اختلاف وزن، تأیید قیمت جدید با فرستنده است.</li>
            <li>پیگیری لحظه‌ای سفیر تا تحویل در دسترس است.</li>
          </ul>
          <Link href="/customer/terms" className="bx-reg-link">
            متن کامل قوانین ›
          </Link>
        </div>

        <label className="bx-reg-check">
          <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
          <span>ضوابط و قوانین بارو را خوانده‌ام و می‌پذیرم.</span>
        </label>

        <button type="button" className="bx-auth-cta" disabled={!canSubmit} onClick={handleRegister}>
          {loading ? 'در حال ثبت…' : 'تأیید و ورود به خانه'}
        </button>
      </div>

      <style>{`
        .bx-reg {
          min-height: 100dvh;
          max-width: 430px;
          margin: 0 auto;
          background:
            radial-gradient(ellipse 80% 40% at 50% 0%, color-mix(in srgb, var(--accent-600) 12%, transparent), transparent 55%),
            var(--cream-50);
          font-family: 'Vazirmatn', sans-serif;
        }
        .bx-reg-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 12px 16px;
          font-weight: 800;
          color: var(--ink-900);
          border-bottom: 1px solid var(--cream-200);
        }
        .bx-reg-back {
          width: 36px; height: 36px; border: none; border-radius: 12px;
          background: var(--cream-100); color: var(--accent-600);
          font-size: 1.5rem; line-height: 1; cursor: pointer;
        }
        .bx-reg-body { padding: 22px 20px 32px; }
        .bx-reg-hero { text-align: center; margin-bottom: 22px; display:flex; flex-direction:column; align-items:center; gap:8px; }
        .bx-reg-hero h1 { margin: 4px 0 0; font-size: 1.35rem; font-weight: 900; color: var(--ink-900); }
        .bx-reg-hero p { margin: 0; font-size: 0.86rem; color: var(--ink-500); line-height: 1.6; max-width: 18rem; }
        .bx-reg-card {
          margin-top: 18px;
          padding: 16px;
          border-radius: 16px;
          background: var(--cream-100);
          border: 1px solid var(--cream-200);
        }
        .bx-reg-card-title { font-size: 0.88rem; font-weight: 800; color: var(--ink-900); margin-bottom: 10px; }
        .bx-reg-list { margin: 0; padding-inline-start: 18px; color: var(--ink-500); font-size: 0.78rem; line-height: 1.7; font-weight: 500; }
        .bx-reg-link { display: inline-block; margin-top: 10px; color: var(--accent-600); font-size: 0.78rem; font-weight: 700; text-decoration: none; }
        .bx-reg-check {
          display: flex; align-items: flex-start; gap: 10px;
          margin: 16px 0 8px; cursor: pointer; font-size: 0.84rem; font-weight: 600; color: var(--ink-700); line-height: 1.5;
        }
        .bx-reg-check input { width: 18px; height: 18px; margin-top: 2px; accent-color: var(--accent-600); }
      `}</style>
    </main>
  );
}
