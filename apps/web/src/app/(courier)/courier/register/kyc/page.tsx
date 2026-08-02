'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

const TIERS = [
  { key: 'four_wheel', label: 'گاری' },
  { key: 'two_wheel', label: 'دوچرخ' },
  { key: 'on_foot', label: 'پیاده' },
];

export default function CourierKycStep1() {
  const router = useRouter();
  const [name, setName] = useState('محمد رضا کریمی');
  const [nationalId, setNationalId] = useState('۱۲۳۴۵۶۷۸۹۰');
  const [tier, setTier] = useState('two_wheel');

  return (
    <>
      <div className="hdr"><button className="back" type="button" onClick={() => router.back()}>‹</button><span className="hdr-title">ثبت‌نام پیک</span></div>
      <div className="body">
        <div style={{ textAlign: 'center', marginBottom: 14 }}>
          <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--accent-600)', letterSpacing: '0.1em' }}>گام ۱ از ۳ · اطلاعات پایه</span>
        </div>
        <div className="stepper" style={{ marginBottom: 24 }}>
          <div className="step current"><div className="step-dot">۱</div><div className="step-label">اطلاعات<br/>پایه</div></div>
          <div className="step"><div className="step-dot">۲</div><div className="step-label">بارگذاری<br/>مدارک</div></div>
          <div className="step"><div className="step-dot">۳</div><div className="step-label">قوانین<br/>و پذیرش</div></div>
        </div>
        <div className="label first">اطلاعات هویتی</div>
        <input className="input" type="text" placeholder="مثال: محمد رضا کریمی" value={name} onChange={e => setName(e.target.value)} />
        <div className="label">کد ملی</div>
        <input className="input" type="text" placeholder="۱۲۳۴۵۶۷۸۹۰" value={nationalId} onChange={e => setNationalId(e.target.value)} style={{ direction: 'ltr', textAlign: 'left' }} />
        <div className="label">اتباع خارجی (اگر غیرایرانی هستید) — اختیاری</div>
        <input className="input" type="text" placeholder="کد اتباع" />
        <div className="label">نوع فعالیت</div>
        <div className="tiers">
          {TIERS.map(t => {
            const active = tier === t.key;
            return (
              <div key={t.key} className={`tier ${active ? 'selected' : ''}`} onClick={() => setTier(t.key)}>
                <div className="tier-icon"><svg width="44" height="44" viewBox="0 0 48 48"><g fill="none" stroke={active ? 'var(--accent-600)' : 'var(--ink-500)'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  {t.key === 'four_wheel' && <><rect x="8" y="18" width="22" height="14" rx="2"/><line x1="12" y1="18" x2="12" y2="14"/><line x1="26" y1="18" x2="26" y2="14"/><line x1="8" y1="32" x2="4" y2="38"/><line x1="30" y1="32" x2="34" y2="38"/><circle cx="7" cy="39" r="3"/><circle cx="33" cy="39" r="3"/></>}
                  {t.key === 'two_wheel' && <><rect x="16" y="8" width="14" height="26" rx="2"/><line x1="14" y1="34" x2="40" y2="34"/><line x1="40" y1="34" x2="40" y2="38"/><line x1="16" y1="38" x2="16" y2="36"/><line x1="16" y1="36" x2="40" y2="36"/><circle cx="14" cy="40" r="3"/><circle cx="30" cy="40" r="3"/><path d="M16 12 L10 12 L10 22 L16 22"/></>}
                  {t.key === 'on_foot' && <><circle cx="24" cy="10" r="4"/><line x1="24" y1="14" x2="24" y2="28"/><line x1="24" y1="20" x2="14" y2="28"/><line x1="24" y1="20" x2="34" y2="28"/><line x1="24" y1="28" x2="18" y2="40"/><line x1="24" y1="28" x2="30" y2="40"/></>}
                </g></svg></div>
                <div className="tier-name">{t.label}</div>
              </div>
            );
          })}
        </div>
        <p className="text-xs" style={{ marginBottom: 14 }}>نوع فعالیت شما تعیین می‌کند کدام سفارش‌ها به شما نمایش داده شود.</p>
        <button className="btn-primary" onClick={() => router.push('/courier/register/documents')}>ادامه ←</button>
      </div>
      <style>{`
        .hdr { display:flex; align-items:center; padding:8px 20px 12px; border-bottom:1px solid var(--cream-200); gap:8px; }
        .back { font-size:1.8rem; font-weight:600; color:var(--accent-600); cursor:pointer; line-height:1; }
        .hdr-title { font-size:1rem; font-weight:800; color:var(--ink-900); flex:1; }
        .body { padding:20px; }
        .stepper { display:flex; justify-content:space-between; position:relative; padding:0 4px; }
        .stepper::before { content:''; position:absolute; top:8px; left:4px; right:4px; height:2px; background:var(--cream-200); }
        .step { position:relative; z-index:2; display:flex; flex-direction:column; align-items:center; gap:6px; }
        .step-dot { width:18px; height:18px; border-radius:4px; background:var(--cream-200); display:flex; align-items:center; justify-content:center; font-size:0.6rem; font-weight:700; }
        .step.current .step-dot { background:var(--accent-500); color:var(--cream-50); }
        .step-label { font-size:0.6rem; font-weight:600; color:var(--ink-500); text-align:center; line-height:1.2; }
        .step.current .step-label { color:var(--accent-600); font-weight:700; }
        .label { font-size:0.72rem; font-weight:700; color:var(--ink-500); letter-spacing:0.08em; margin:16px 0 10px; }
        .label.first { margin-top:0; }
        .input { width:100%; padding:14px 16px; background:var(--cream-100); border:1px solid var(--cream-300); border-radius:8px; font-family:'Vazirmatn',sans-serif; font-size:0.95rem; font-weight:500; color:var(--ink-900); outline:none; }
        .input::placeholder { color:var(--ink-300); }
        .tiers { display:flex; gap:8px; margin-bottom:20px; }
        .tier { flex:1; padding:14px 8px 10px; border:1px solid var(--cream-300); border-radius:8px; text-align:center; background:var(--cream-50); cursor:pointer; transition:all 0.15s; }
        .tier.selected { background:var(--cream-100); border-color:var(--accent-600); box-shadow:0 0 0 2px var(--accent-600); }
        .tier-name { font-size:0.78rem; font-weight:700; color:var(--ink-700); }
        .tier.selected .tier-name { color:var(--accent-600); font-weight:800; }
        .tier-icon { margin-bottom:6px; display:flex; align-items:center; justify-content:center; }
        .text-xs { font-size:0.72rem; color:var(--ink-500); }
        .btn-primary { width:100%; padding:16px; background:var(--accent-600); color:var(--cream-50); font-family:'Vazirmatn',sans-serif; font-size:0.95rem; font-weight:700; border:none; border-radius:8px; cursor:pointer; }
      `}</style>
    </>
  );
}
