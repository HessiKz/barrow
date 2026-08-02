'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [accepted, setAccepted] = useState(true);
  const [loading, setLoading] = useState(false);

  const handleRegister = async () => {
    if (!accepted) return;
    setLoading(true);
    try {
      if (name.trim()) {
        await fetch('/api/auth/profile', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fullName: name.trim() }),
        });
      }
      router.push('/dashboard');
    } catch {
      router.push('/dashboard');
    }
  };

  return (
    <>
      <div className="hdr">
        <button className="back" type="button" onClick={() => router.back()}>‹</button>
        <span className="hdr-title">تکمیل ثبت‌نام</span>
      </div>
      <div className="px-5 py-4">
        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          <div className="avatar" style={{ width: 72, height: 72, fontSize: '1.6rem' }}>ع</div>
        </div>
        <div className="label first">نام و نام خانوادگی</div>
        <input className="input" type="text" placeholder="مثال: علی رضایی" value={name} onChange={e => setName(e.target.value)} />

        <div className="label">قوانین و شرایط</div>
        <div className="card">
          <div className="card-title">قوانین مشتریان بارو — نسخه ۲.۰</div>
          <p className="terms-summary">۱. استفاده از خدمات بارو به معنی پذیرش کامل قوانین است.<br/>۲. قیمت نهایی بر پایه وزن اعلامی و مسافت پیاده محاسبه می‌شود.<br/>۳. در صورت اختلاف وزن، مشتری باید قیمت جدید را تأیید کند…</p>
          <button className="btn-link" style={{ fontSize: '0.75rem' }} onClick={() => router.push('/customer/terms')}>متن کامل قوانین ›</button>
        </div>
        <div className="checkbox-row" onClick={() => setAccepted(!accepted)}>
          <div className={`checkbox ${accepted ? 'checked' : ''}`} />
          <div className="terms-accept-text">قوانین و شرایط بارو را می‌پذیرم</div>
        </div>
        <button className="btn-primary" style={{ marginTop: 14 }} disabled={loading || !accepted} onClick={handleRegister}>
          {loading ? 'در حال ثبت‌نام...' : 'ثبت‌نام ←'}
        </button>
      </div>
      <style>{`
        .hdr { display: flex; align-items: center; padding: 8px 20px 12px; border-bottom: 1px solid var(--cream-200); gap: 8px; }
        .back { font-size: 1.8rem; font-weight: 600; color: var(--accent-600); cursor: pointer; line-height: 1; }
        .hdr-title { font-size: 1rem; font-weight: 800; color: var(--ink-900); flex: 1; }
        .avatar { border-radius: 50%; background: var(--cream-200); display: flex; align-items: center; justify-content: center; color: var(--ink-500); font-weight: 700; margin: 0 auto; }
        .btn-link { background: none; border: none; color: var(--accent-600); font-size: 0.85rem; font-weight: 600; cursor: pointer; font-family: 'Vazirmatn', sans-serif; }
        .label { font-size: 0.72rem; font-weight: 700; color: var(--ink-500); letter-spacing: 0.08em; margin: 16px 0 10px; }
        .label.first { margin-top: 0; }
        .input { width: 100%; padding: 14px 16px; background: var(--cream-100); border: 1px solid var(--cream-300); border-radius: 8px; font-family: 'Vazirmatn', sans-serif; font-size: 0.95rem; font-weight: 500; color: var(--ink-900); outline: none; }
        .input::placeholder { color: var(--ink-300); }
        .card { background: var(--cream-100); border: 1px solid var(--cream-200); border-radius: 8px; padding: 16px; margin-bottom: 14px; }
        .card-title { font-size: 0.82rem; color: var(--ink-700); font-weight: 700; margin-bottom: 8px; }
        .terms-summary { font-size: 0.72rem; color: var(--ink-500); line-height: 1.6; margin-bottom: 8px; }
        .terms-accept-text { font-size: 0.82rem; color: var(--ink-700); }
        .checkbox-row { display: flex; align-items: flex-start; gap: 10px; cursor: pointer; }
        .checkbox { width: 22px; height: 22px; border: 2px solid var(--cream-400); border-radius: 4px; flex-shrink: 0; position: relative; }
        .checkbox.checked { background: var(--accent-600); border-color: var(--accent-600); }
        .checkbox.checked::after { content: '✓'; position: absolute; top: 50%; left: 50%; transform: translate(-50%,-50%); color: var(--cream-50); font-size: 0.85rem; font-weight: 700; }
        .btn-primary { width: 100%; padding: 16px; background: var(--accent-600); color: var(--cream-50); font-family: 'Vazirmatn', sans-serif; font-size: 0.95rem; font-weight: 700; border: none; border-radius: 8px; cursor: pointer; }
        .btn-primary:disabled { opacity: 0.5; cursor: default; }
      `}</style>
    </>
  );
}
