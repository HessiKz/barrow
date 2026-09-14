'use client';

import { useRouter } from '@/lib/motion/navigation';
import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { fromPersianDigits, toPersianDigits } from '@barrow/types';
import { Logo } from '@/components/brand/Logo';
import { courierPostLoginPath } from '@/lib/courier/kyc-draft';
import { StepTransition } from '@/components/motion/StepTransition';

type Step = 'phone' | 'otp';
const DIGITS = 6;

function onlyDigits(value: string) {
  return fromPersianDigits(value)
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[^0-9]/g, '');
}

export default function CourierLoginPage() {
  const [step, setStep] = useState<Step>('phone');
  const [stepDir, setStepDir] = useState<1 | -1>(1);
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const submitting = useRef(false);
  const router = useRouter();

  const goOtp = () => {
    setStepDir(1);
    setStep('otp');
  };

  const handlePhoneSubmit = async () => {
    if (!/^09\d{9}$/.test(phone)) {
      setError('شماره موبایل معتبر نیست');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/otp/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, purpose: 'login', role: 'courier' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'خطا در ارسال کد');
        return;
      }
      setCode('');
      goOtp();
    } catch {
      setError('ارتباط با سرور برقرار نشد');
    } finally {
      setLoading(false);
    }
  };

  const handleOtpSubmit = async (rawCode?: string) => {
    const finalCode = onlyDigits(rawCode ?? code);
    if (finalCode.length < DIGITS || submitting.current) return;
    submitting.current = true;
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, code: finalCode, purpose: 'login', role: 'courier' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'کد نادرست است');
        submitting.current = false;
        return;
      }
      if (data?.user?.role && data.user.role !== 'courier') {
        setError('ورود سفیر انجام نشد. دوباره تلاش کنید.');
        submitting.current = false;
        return;
      }
      let courier = data.courier;
      if (!courier) {
        try {
          const profileRes = await fetch('/api/courier/profile');
          if (profileRes.ok) {
            const p = await profileRes.json();
            courier = {
              kycStatus: p.kycStatus,
              hasDocuments: p.registrationComplete,
              rejectionReason: p.rejectionReason,
            };
          } else {
            courier = null;
          }
        } catch {
          courier = null;
        }
      }
      router.replace(courierPostLoginPath(courier));
    } catch {
      setError('ارتباط با سرور برقرار نشد');
      submitting.current = false;
    } finally {
      setLoading(false);
    }
  };

  const syncCodeFromInputs = () => {
    const next = inputRefs.current.map((el) => onlyDigits(el?.value ?? '')).join('');
    setCode(next);
    return next;
  };

  const handleDigit = (i: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const digits = onlyDigits(e.target.value);
    if (!digits) {
      if (inputRefs.current[i]) inputRefs.current[i]!.value = '';
      syncCodeFromInputs();
      return;
    }
    inputRefs.current[i]!.value = digits[digits.length - 1];
    if (i < DIGITS - 1) inputRefs.current[i + 1]?.focus();
    const next = syncCodeFromInputs();
    if (next.length === DIGITS) void handleOtpSubmit(next);
  };

  const handleOtpKey = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (inputRefs.current[i]?.value) {
        inputRefs.current[i]!.value = '';
        syncCodeFromInputs();
      } else if (i > 0) {
        inputRefs.current[i - 1]?.focus();
      }
    }
    if (e.key === 'Enter') void handleOtpSubmit();
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const data = onlyDigits(e.clipboardData.getData('text')).slice(0, DIGITS).split('');
    data.forEach((v, j) => {
      if (inputRefs.current[j]) inputRefs.current[j]!.value = v;
    });
    const next = data.length < DIGITS ? data.length : DIGITS - 1;
    inputRefs.current[next]?.focus();
    const joined = syncCodeFromInputs();
    if (joined.length === DIGITS) void handleOtpSubmit(joined);
  };

  useEffect(() => {
    if (step === 'otp') inputRefs.current[0]?.focus();
  }, [step]);

  return (
    <div className="bx-auth-form">
      {error ? <div className="bx-auth-error">{error}</div> : null}

      <StepTransition stepKey={step} direction={stepDir}>
      {step === 'phone' ? (
        <>
          <div className="bx-auth-brand">
            <Logo size={116} />
            <div className="bx-auth-brand-name">بارو</div>
            <div className="bx-auth-brand-tag">ورود سفیر</div>
          </div>
          <h1 className="bx-auth-title">ورود سفیران بارو</h1>
          <p className="bx-auth-sub">شماره موبایل خود را وارد کنید تا کد تأیید برایتان ارسال شود.</p>
          <label className="bx-auth-label" htmlFor="courier-phone">
            شماره موبایل
          </label>
          <input
            id="courier-phone"
            className="bx-auth-input"
            type="tel"
            inputMode="numeric"
            autoComplete="tel"
            placeholder="۰۹۱۲۳۴۵۶۷۸۹"
            value={toPersianDigits(phone)}
            onChange={(e) => setPhone(onlyDigits(e.target.value).slice(0, 11))}
            style={{ direction: 'ltr', textAlign: 'left' }}
          />
          <button type="button" className="bx-auth-cta" onClick={handlePhoneSubmit} disabled={loading}>
            {loading ? 'در حال ارسال…' : 'ارسال کد تأیید'}
          </button>
          <div style={{ textAlign: 'center' }}>
            <button type="button" className="bx-auth-link" onClick={() => router.push('/login')}>
              ورود به عنوان فرستنده
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="bx-auth-brand">
            <Logo size={96} />
            <div className="bx-auth-brand-name">بارو</div>
          </div>
          <h1 className="bx-auth-title">کد تأیید را وارد کنید</h1>
          <p className="bx-auth-sub">
            کد ارسال‌شده به{' '}
            <b style={{ fontWeight: 800, direction: 'ltr', unicodeBidi: 'embed' }}>
              {toPersianDigits(phone.slice(0, 4))}…{toPersianDigits(phone.slice(7))}
            </b>{' '}
            را وارد کنید.
          </p>
          <div className="bx-auth-otp">
            {Array.from({ length: DIGITS }).map((_, i) => (
              <input
                key={i}
                ref={(el) => {
                  inputRefs.current[i] = el;
                }}
                className={`bx-auth-otp-cell${code[i] ? ' is-filled' : ''}`}
                type="tel"
                inputMode="numeric"
                autoComplete={i === 0 ? 'one-time-code' : 'off'}
                maxLength={1}
                onChange={(e) => handleDigit(i, e)}
                onKeyDown={(e) => handleOtpKey(i, e)}
                onFocus={(e) => e.target.select()}
                onPaste={handlePaste}
                aria-label={`رقم ${i + 1}`}
              />
            ))}
          </div>
          <button
            type="button"
            className="bx-auth-cta"
            onClick={() => handleOtpSubmit()}
            disabled={code.length < DIGITS || loading}
          >
            {loading ? 'در حال تأیید…' : 'تأیید و ورود'}
          </button>
        </>
      )}
      </StepTransition>
    </div>
  );
}
