'use client';

import { useRouter } from '@/lib/motion/navigation';
import { useEffect, useState } from 'react';
import {
  CourierRegisterStepper,
  courierRegShellCss,
} from '@/components/courier/CourierRegisterShell';
import { CaptureStudio } from '@/components/courier/CaptureStudio';
import {
  loadCourierKycDraft,
  saveCourierKycDraft,
} from '@/lib/courier/kyc-draft';
import { extensionForBlob, uploadGuardianLetter } from '@/lib/courier/kyc-media';

export default function CourierGuardianStep() {
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [mobile, setMobile] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpVerified, setOtpVerified] = useState(false);
  const [letterUrl, setLetterUrl] = useState<string | undefined>();
  const [letterName, setLetterName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [studio, setStudio] = useState(false);

  useEffect(() => {
    const draft = loadCourierKycDraft();
    if (!draft?.fullName || !draft?.birthDate) {
      router.replace('/courier/register/kyc');
      return;
    }
    if (draft.guardian) {
      setFullName(draft.guardian.guardianFullName || '');
      setNationalId(draft.guardian.guardianNationalId || '');
      setMobile(draft.guardian.guardianMobile || '');
      setOtpVerified(draft.guardian.otpVerified);
      setLetterUrl(draft.guardian.letterUrl);
      setLetterName(draft.guardian.letterUrl ? 'رضایت‌نامه آپلود شده' : '');
      if (draft.guardian.otpVerified) setOtpSent(true);
    }
  }, [router]);

  const sendOtp = async () => {
    if (!/^09\d{9}$/.test(mobile)) {
      setError('شماره موبایل ولی یا سرپرست را صحیح وارد کنید');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/otp/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: mobile, purpose: 'guardian_consent', role: 'courier' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'ارسال کد ناموفق بود');
        return;
      }
      setOtpSent(true);
    } catch {
      setError('ارتباط با سرور برقرار نشد');
    } finally {
      setLoading(false);
    }
  };

  const verifyOtp = async () => {
    if (otp.trim().length < 4) {
      setError('کد تایید را وارد کنید');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: mobile, code: otp.trim(), purpose: 'guardian_consent', role: 'courier' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'کد تایید نادرست است');
        return;
      }
      setOtpVerified(true);
    } catch {
      setError('ارتباط با سرور برقرار نشد');
    } finally {
      setLoading(false);
    }
  };

  const uploadLetterBlob = async (blob: Blob) => {
    setError('');
    setUploading(true);
    try {
      const { url } = await uploadGuardianLetter(blob, `guardian_letter.${extensionForBlob(blob)}`);
      setLetterUrl(url);
      setLetterName('رضایت‌نامه ثبت شد');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'آپلود رضایت‌نامه ناموفق بود');
    } finally {
      setUploading(false);
    }
  };

  const continueNext = () => {
    if (!fullName.trim() || fullName.trim().length < 3) {
      setError('نام ولی یا سرپرست را کامل وارد کنید');
      return;
    }
    if (!otpVerified) {
      setError('تایید شماره موبایل ولی یا سرپرست الزامی است');
      return;
    }
    saveCourierKycDraft({
      guardian: {
        guardianFullName: fullName.trim(),
        guardianNationalId: nationalId.trim() || undefined,
        guardianMobile: mobile,
        otpVerified: true,
        letterUrl,
      },
    });
    router.push('/courier/register/documents');
  };

  return (
    <main className="bx-creg" dir="rtl">
      <header className="bx-creg-top">
        <button type="button" className="bx-creg-back" onClick={() => router.push('/courier/register/kyc')} aria-label="بازگشت">
          ‹
        </button>
        <span>تایید ولی / سرپرست</span>
        <span style={{ width: 36 }} />
      </header>

      <div className="bx-creg-body">
        <span className="bx-creg-kicker">تایید سرپرست برای زیر ۱۸ سال</span>
        <CourierRegisterStepper current={2} />

        <h1 className="bx-creg-title">رضایت ولی یا سرپرست</h1>
        <p className="bx-creg-lead">
          طبق سیاست بارو، سفیران ۱۵ تا ۱۷ سال باید با تایید یک والد یا سرپرست ثبت‌نام کنند. کد تایید به موبایل سرپرست ارسال می‌شود.
        </p>

        {error ? <div className="bx-auth-error">{error}</div> : null}

        <label className="bx-auth-label" htmlFor="g-name">نام و نام خانوادگی ولی/سرپرست</label>
        <input
          id="g-name"
          className="bx-auth-input"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="مثال: علی کریمی (پدر)"
        />

        <label className="bx-auth-label" htmlFor="g-nid" style={{ marginTop: 16 }}>
          کد ملی سرپرست (اختیاری)
        </label>
        <input
          id="g-nid"
          className="bx-auth-input"
          value={nationalId}
          onChange={(e) => setNationalId(e.target.value.replace(/[^0-9]/g, '').slice(0, 10))}
          placeholder="۱۰ رقم"
          inputMode="numeric"
          style={{ direction: 'ltr', textAlign: 'left' }}
        />

        <label className="bx-auth-label" htmlFor="g-mob" style={{ marginTop: 16 }}>
          موبایل سرپرست
        </label>
        <input
          id="g-mob"
          className="bx-auth-input"
          value={mobile}
          disabled={otpVerified}
          onChange={(e) => setMobile(e.target.value.replace(/[^0-9]/g, '').slice(0, 11))}
          placeholder="۰۹۱۲۳۴۵۶۷۸۹"
          inputMode="numeric"
          style={{ direction: 'ltr', textAlign: 'left' }}
        />

        {!otpVerified ? (
          <div style={{ marginTop: 12 }}>
            {!otpSent ? (
              <button type="button" className="bx-auth-cta ghost" onClick={sendOtp} disabled={loading}>
                {loading ? 'در حال ارسال…' : 'ارسال کد تایید'}
              </button>
            ) : (
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="bx-auth-input"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                  placeholder="کد تایید"
                  inputMode="numeric"
                  style={{ direction: 'ltr', textAlign: 'left' }}
                />
                <button type="button" className="bx-auth-cta ghost" onClick={verifyOtp} disabled={loading} style={{ whiteSpace: 'nowrap' }}>
                  تایید
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="bx-creg-card" style={{ borderInlineStartColor: 'var(--success)', marginTop: 12 }}>
            ✓ موبایل سرپرست تایید شد
          </div>
        )}

        <div className="bx-auth-label" style={{ marginTop: 18 }}>
          رضایت‌نامه امضاشده (اختیاری · با دوربین همین صفحه)
        </div>
        <button
          type="button"
          className="bx-guard-letter"
          onClick={() => setStudio(true)}
          disabled={uploading}
        >
          {uploading ? 'در حال آپلود…' : (letterName || letterUrl) ? 'تغییر تصویر رضایت‌نامه' : 'باز کردن دوربین برای رضایت‌نامه'}
        </button>
        {letterUrl ? (
          <div className="bx-guard-preview">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={letterUrl} alt="" />
          </div>
        ) : null}

        <button type="button" className="bx-auth-cta" onClick={continueNext} disabled={loading}
          style={{ marginTop: 18 }}>
          ادامه ←
        </button>
        <p className="bx-creg-hint" style={{ textAlign: 'center' }}>گام بعد: بارگذاری مدارک هویتی</p>
      </div>

      <CaptureStudio
        open={studio}
        steps={[{
          id: 'guardian_letter',
          title: 'رضایت‌نامه سرپرست',
          hint: 'برگه امضاشده را داخل کادر مستطیلی قرار دهید',
          shape: 'rect',
          facing: 'environment',
        }]}
        onClose={() => setStudio(false)}
        onComplete={(files) => {
          setStudio(false);
          const blob = files.guardian_letter;
          if (blob) void uploadLetterBlob(blob);
        }}
      />

      <style>{`
        ${courierRegShellCss}
        .bx-auth-cta.ghost {
          background: var(--cream-100);
          color: var(--accent-600);
          border: 1.5px solid var(--accent-600);
        }
        .bx-guard-letter {
          width: 100%; padding: 14px; border-radius: 14px;
          border: 1.5px dashed color-mix(in srgb, var(--accent-600) 45%, var(--cream-300));
          background: color-mix(in srgb, var(--accent-600) 6%, var(--cream-50));
          color: var(--ink-700); font-family: inherit; font-weight: 700; font-size: .8rem; cursor: pointer;
        }
        .bx-guard-preview {
          margin-top: 10px; height: 120px; border-radius: 14px; overflow: hidden;
          border: 1px solid var(--cream-200); background: var(--cream-100);
        }
        .bx-guard-preview img { width: 100%; height: 100%; object-fit: cover; }
      `}</style>
    </main>
  );
}
