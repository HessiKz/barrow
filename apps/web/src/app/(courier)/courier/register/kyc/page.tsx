'use client';

import { useRouter } from '@/lib/motion/navigation';
import { useEffect, useState } from 'react';
import { fromPersianDigits, toPersianDigits, ageFromBirthDate } from '@barrow/types';
import { Logo } from '@/components/brand/Logo';
import { GariIcon, HandCartIcon, DollyIcon, WalkIcon } from '@/components/icons/TierIcon';
import {
  CourierRegisterStepper,
  courierRegShellCss,
} from '@/components/courier/CourierRegisterShell';
import { JalaliDatePicker } from '@/components/courier/JalaliDatePicker';
import {
  isValidIranianNationalId,
  loadCourierKycDraft,
  saveCourierKycDraft,
} from '@/lib/courier/kyc-draft';

const TIERS = [
  { key: 'gari' as const, tier: 'four_wheel' as const, label: 'گاری', desc: 'حجم و وزن بالا', Icon: GariIcon },
  { key: 'hand_cart' as const, tier: 'hand_cart' as const, label: 'چرخ‌دستی', desc: 'بار متوسط', Icon: HandCartIcon },
  { key: 'bike' as const, tier: 'two_wheel' as const, label: 'دوچرخه', desc: 'مسیرهای شهری', Icon: DollyIcon },
  { key: 'walk' as const, tier: 'on_foot' as const, label: 'پیاده', desc: 'مسافت کوتاه', Icon: WalkIcon },
];

function activityForTier(tier: 'four_wheel' | 'hand_cart' | 'two_wheel' | 'on_foot') {
  return tier === 'four_wheel' ? 'gari' : tier === 'hand_cart' ? 'hand_cart' : tier === 'on_foot' ? 'walk' : 'bike';
}

function onlyDigits(value: string) {
  return fromPersianDigits(value)
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[^0-9]/g, '');
}

export default function CourierKycStep1() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [foreignCode, setForeignCode] = useState('');
  const [tier, setTier] = useState<'four_wheel' | 'hand_cart' | 'two_wheel' | 'on_foot'>('two_wheel');
  const [activity, setActivity] = useState<'gari' | 'hand_cart' | 'bike' | 'walk'>('bike');
  const [idMode, setIdMode] = useState<'national' | 'foreign'>('national');
  const [birthDate, setBirthDate] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const draft = loadCourierKycDraft();
    if (draft) {
      setName(draft.fullName || '');
      setNationalId(draft.nationalIdNumber || '');
      setForeignCode(draft.foreignNationalCode || '');
      setTier(draft.tier || 'two_wheel');
      setActivity(activityForTier(draft.tier));
      if (draft.birthDate) setBirthDate(draft.birthDate);
      if (draft.foreignNationalCode && !draft.nationalIdNumber) setIdMode('foreign');
    }
    void (async () => {
      try {
        const res = await fetch('/api/courier/profile');
        if (!res.ok) return;
        const p = await res.json();
        if (p.kycStatus === 'approved') {
          router.replace('/courier');
          return;
        }
        if (p.registrationComplete && (p.kycStatus === 'pending' || p.kycStatus === 'needs_in_person_review')) {
          router.replace('/courier');
          return;
        }
        if (p.kycStatus === 'rejected') {
          router.replace('/courier/kyc/rejected');
          return;
        }
        if (p.fullName) setName(p.fullName);
        if (p.nationalIdNumber) {
          setNationalId(p.nationalIdNumber);
          setIdMode('national');
        } else if (p.foreignNationalCode) {
          setForeignCode(p.foreignNationalCode);
          setIdMode('foreign');
        }
        if (p.tier) {
          setTier(p.tier);
          setActivity(activityForTier(p.tier));
        }
      } catch {
        /* ignore */
      }
    })();
  }, [router]);

  const continueNext = async () => {
    if (name.trim().length < 3) {
      setError('نام و نام خانوادگی را کامل وارد کنید');
      return;
    }

    let nationalIdNumber: string | undefined;
    let foreignNationalCode: string | undefined;

    if (idMode === 'national') {
      const nid = onlyDigits(nationalId);
      if (!isValidIranianNationalId(nid)) {
        setError('کد ملی معتبر وارد کنید (۱۰ رقم با رقم کنترل صحیح)');
        return;
      }
      nationalIdNumber = nid;
    } else {
      const code = foreignCode.trim();
      if (code.length < 5) {
        setError('کد اتباع را کامل وارد کنید');
        return;
      }
      foreignNationalCode = code;
    }

    if (!birthDate) {
      setError('تاریخ تولد را وارد کنید');
      return;
    }
    const age = ageFromBirthDate(birthDate);
    if (age >= 0 && age < 15) {
      setError('ثبت‌نام برای افراد زیر ۱۵ سال امکان‌پذیر نیست');
      return;
    }

    setError('');
    setLoading(true);
    saveCourierKycDraft({
      fullName: name.trim(),
      nationalIdNumber: nationalIdNumber ?? '',
      foreignNationalCode: foreignNationalCode ?? '',
      tier,
      birthDate,
    });

    try {
      const res = await fetch('/api/courier/kyc/identity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: name.trim(),
          tier,
          nationalIdNumber: nationalIdNumber ?? null,
          foreignNationalCode: foreignNationalCode ?? null,
          birthDate,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'ذخیره اطلاعات ناموفق بود');
        return;
      }
      const minor = age >= 15 && age < 18;
      router.push(minor ? '/courier/register/guardian' : '/courier/register/documents');
    } catch {
      setError('ارتباط با سرور برقرار نشد');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="bx-creg" dir="rtl">
      <header className="bx-creg-top">
        <button type="button" className="bx-creg-back" onClick={() => router.push('/courier-login')} aria-label="بازگشت">
          ‹
        </button>
        <span>ثبت‌نام سفیر</span>
        <span style={{ width: 36 }} />
      </header>

      <div className="bx-creg-body">
        <div style={{ textAlign: 'center', marginBottom: 8 }}>
          <Logo size={88} />
        </div>
        <span className="bx-creg-kicker">گام ۱ از ۳ · اطلاعات پایه</span>
        <CourierRegisterStepper current={1} />

        <h1 className="bx-creg-title">احراز هویت سفیر</h1>
        <p className="bx-creg-lead">
          برای پیوستن به شبکه سفیران بارو، مشخصات هویتی و نوع فعالیت خود را دقیق وارد کنید. این اطلاعات فقط برای تأیید مدیریت استفاده می‌شود.
        </p>

        {error ? <div className="bx-auth-error">{error}</div> : null}

        <label className="bx-auth-label" htmlFor="c-name">
          نام و نام خانوادگی (مطابق کارت شناسایی)
        </label>
        <input
          id="c-name"
          className="bx-auth-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="مثال: محمد رضا کریمی"
          autoComplete="name"
        />

        <label className="bx-auth-label" htmlFor="c-birth" style={{ marginTop: 16 }}>
          تاریخ تولد (مطابق کارت ملی · تقویم ایران)
        </label>
        <JalaliDatePicker id="c-birth" value={birthDate} onChange={setBirthDate} />
        <p className="bx-creg-hint">افراد زیر ۱۵ سال امکان ثبت‌نام ندارند. ۱۵ تا ۱۷ سال با تایید ولی/سرپرست ثبت‌نام می‌کنند.</p>

        <div className="bx-auth-label" style={{ marginTop: 16 }}>
          نوع مدرک هویتی
        </div>
        <div className="bx-id-modes">
          <button
            type="button"
            className={`bx-id-mode${idMode === 'national' ? ' is-active' : ''}`}
            onClick={() => setIdMode('national')}
          >
            کد ملی ایرانی
          </button>
          <button
            type="button"
            className={`bx-id-mode${idMode === 'foreign' ? ' is-active' : ''}`}
            onClick={() => setIdMode('foreign')}
          >
            کد اتباع خارجی
          </button>
        </div>

        {idMode === 'national' ? (
          <>
            <label className="bx-auth-label" htmlFor="c-nid" style={{ marginTop: 12 }}>
              کد ملی
            </label>
            <input
              id="c-nid"
              className="bx-auth-input"
              value={toPersianDigits(nationalId)}
              onChange={(e) => setNationalId(onlyDigits(e.target.value).slice(0, 10))}
              placeholder="۱۰ رقم"
              inputMode="numeric"
              style={{ direction: 'ltr', textAlign: 'left' }}
            />
          </>
        ) : (
          <>
            <label className="bx-auth-label" htmlFor="c-fid" style={{ marginTop: 12 }}>
              کد اتباع / اقامت
            </label>
            <input
              id="c-fid"
              className="bx-auth-input"
              value={foreignCode}
              onChange={(e) => setForeignCode(e.target.value)}
              placeholder="کد اتباع"
              style={{ direction: 'ltr', textAlign: 'left' }}
            />
          </>
        )}

        <div className="bx-auth-label" style={{ marginTop: 18 }}>
          نوع فعالیت
        </div>
        <div className="bx-reg-tiers">
          {TIERS.map(({ key, tier: apiTier, label, desc, Icon }) => {
            const active = activity === key;
            return (
              <button
                key={key}
                type="button"
                className={`bx-reg-tier${active ? ' is-active' : ''}`}
                onClick={() => {
                  setActivity(key);
                  setTier(apiTier);
                }}
              >
                <Icon size={48} />
                <span className="bx-reg-tier-copy">
                  <span>{label}</span>
                  <small>{desc}</small>
                </span>
              </button>
            );
          })}
        </div>
        <p className="bx-creg-hint">نوع فعالیت مشخص می‌کند کدام سفارش‌ها به شما نمایش داده شود.</p>

        <div className="bx-creg-card">
          پس از تکمیل ثبت‌نام، مدارک شما حداکثر ظرف ۴۸ ساعت توسط مدیریت بررسی می‌شود. تا پیش از تأیید، دسترسی به داشبورد سفیر قفل است.
        </div>

        <button type="button" className="bx-auth-cta" onClick={continueNext} disabled={loading}>
          {loading ? 'در حال ذخیره…' : 'ادامه ←'}
        </button>
      </div>

      <style>{`
        ${courierRegShellCss}
        .bx-id-modes { display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:8px; }
        .bx-id-mode {
          border:1.5px solid var(--cream-300); background:var(--cream-50); border-radius:12px;
          padding:12px 10px; font-family:inherit; font-weight:800; font-size:0.8rem; color:var(--ink-700); cursor:pointer;
        }
        .bx-id-mode.is-active { border-color:var(--accent-600); color:var(--accent-600); box-shadow:0 0 0 2px color-mix(in srgb, var(--accent-600) 22%, transparent); }
        .bx-reg-tiers { display:grid; grid-template-columns:repeat(2,1fr); gap:8px; margin-top:8px; }
        .bx-reg-tier {
          display:flex; flex-direction:column; align-items:center; gap:8px; padding:14px 8px 12px;
          border-radius:16px; border:1.5px solid var(--cream-300); background:var(--cream-50);
          cursor:pointer; font-family:inherit; font-weight:800; font-size:0.78rem; color:var(--ink-700);
        }
        .bx-reg-tier-copy { display:flex; flex-direction:column; align-items:center; gap:3px; }
        .bx-reg-tier small { font-size:0.62rem; font-weight:600; color:var(--ink-500); text-align:center; line-height:1.3; }
        .bx-reg-tier .bx-tier-well { width: 48px; height: 48px; }
        .bx-reg-tier.is-active { border-color:var(--accent-600); box-shadow:0 0 0 2px color-mix(in srgb, var(--accent-600) 25%, transparent); color:var(--accent-600); }
        .bx-reg-tier.is-active small { color:var(--accent-500); }
      `}</style>
    </main>
  );
}
