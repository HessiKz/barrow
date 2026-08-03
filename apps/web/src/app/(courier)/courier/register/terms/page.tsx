'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

export default function CourierTerms() {
  const router = useRouter();
  const [accept, setAccept] = useState(false);
  const [loading, setLoading] = useState(false);

  const finish = async () => {
    if (!accept || loading) return;
    setLoading(true);
    try {
      const termsRes = await fetch('/api/terms?role=courier');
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
      router.push('/courier/kyc/pending');
    } catch {
      router.push('/courier/kyc/pending');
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
        <span>قوانین سفیران</span>
        <span style={{ width: 36 }} />
      </header>

      <div className="bx-reg-body">
        <div className="bx-reg-step">گام ۳ از ۳ · پذیرش قوانین</div>
        <h1 className="bx-reg-title">ضوابط و قوانین سفیران بارو</h1>
        <p className="bx-reg-lead">برای فعال‌سازی حساب سفیر، پذیرش قوانین الزامی است.</p>

        <div className="bx-reg-card">
          <p>
            <b>۱. حریم خصوصی</b>
            <br />
            سفیر موظف به رعایت حریم خصوصی فرستندگان است و نباید مشخصات تماس را با کسی به اشتراک بگذارد.
          </p>
          <p>
            <b>۲. اندازه‌گیری وزن</b>
            <br />
            وزن باید دقیق اندازه‌گیری شود. در اختلاف بیش از ۲ کیلوگرم، قبل از حرکت اعلام شود و فرستنده قیمت جدید را تأیید کند.
          </p>
          <p>
            <b>۳. زمان پاسخ</b>
            <br />
            سفیر ۳۰ دقیقه فرصت دارد پس از پذیرش سفارش به مبدأ برسد.
          </p>
          <p>
            <b>۴. پرداخت</b>
            <br />
            درآمد سفیر پس از تأیید تحویل، حداکثر ۴۸ ساعت بعد واریز می‌شود. کارمزد پلتفرم ۳٪ از کرایه است.
          </p>
        </div>

        <label className="bx-reg-check">
          <input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} />
          <span>ضوابط و قوانین سفیران بارو را خوانده‌ام و می‌پذیرم.</span>
        </label>

        <button type="button" className="bx-auth-cta" disabled={!accept || loading} onClick={finish}>
          {loading ? 'در حال ثبت…' : 'ثبت‌نام نهایی'}
        </button>
        <p className="bx-reg-hint">پس از تأیید مدیریت، می‌توانید سفارش‌ها را بپذیرید.</p>
      </div>

      <style>{`
        .bx-reg { min-height:100dvh; max-width:430px; margin:0 auto; background:var(--cream-50); font-family:'Vazirmatn',sans-serif; }
        .bx-reg-top { display:flex; align-items:center; justify-content:space-between; padding:12px 16px; font-weight:800; border-bottom:1px solid var(--cream-200); }
        .bx-reg-back { width:36px; height:36px; border:none; border-radius:12px; background:var(--cream-100); color:var(--accent-600); font-size:1.5rem; cursor:pointer; }
        .bx-reg-body { padding:22px 20px 32px; }
        .bx-reg-step { font-size:0.74rem; font-weight:700; color:var(--accent-600); margin-bottom:8px; }
        .bx-reg-title { margin:0 0 6px; font-size:1.2rem; font-weight:900; color:var(--ink-900); }
        .bx-reg-lead { margin:0 0 16px; color:var(--ink-500); font-size:0.84rem; line-height:1.55; }
        .bx-reg-card { padding:16px; border-radius:16px; background:var(--cream-100); border:1px solid var(--cream-200); max-height:260px; overflow:auto; }
        .bx-reg-card p { margin:0 0 12px; font-size:0.78rem; color:var(--ink-500); line-height:1.7; }
        .bx-reg-card p:last-child { margin-bottom:0; }
        .bx-reg-check { display:flex; gap:10px; align-items:flex-start; margin:16px 0 10px; cursor:pointer; font-size:0.84rem; font-weight:600; color:var(--ink-700); line-height:1.5; }
        .bx-reg-check input { width:18px; height:18px; margin-top:2px; accent-color:var(--accent-600); }
        .bx-reg-hint { margin-top:12px; text-align:center; font-size:0.74rem; color:var(--ink-500); }
      `}</style>
    </main>
  );
}
