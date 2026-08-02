'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { fromPersianDigits, toPersianDigits } from '@barrow/types';
import { Logo } from '@/components/brand/Logo';

type Step = 'phone' | 'otp';
const DIGITS = 6;

function onlyDigits(value: string) {
  return fromPersianDigits(value)
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[^0-9]/g, '');
}

export default function LoginPage() {
  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const submitting = useRef(false);
  const router = useRouter();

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
        body: JSON.stringify({ phone, purpose: 'login' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'خطا در ارسال کد');
        return;
      }
      setCode('');
      setStep('otp');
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
        body: JSON.stringify({ phone, code: finalCode, purpose: 'login' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'کد نادرست است');
        submitting.current = false;
        return;
      }
      // Full navigation so middleware sees the new session cookie reliably.
      window.location.assign('/dashboard');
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
    <div style={{ padding: '40px 20px 20px', textAlign: 'center' }}>
      {error && (
        <div
          style={{
            marginBottom: 12,
            padding: '10px 16px',
            borderRadius: 8,
            background: 'rgba(160,69,69,0.1)',
            color: 'var(--danger)',
            fontSize: '0.82rem',
            fontWeight: 600,
          }}
        >
          {error}
        </div>
      )}
      {step === 'phone' && (
        <>
          <div style={{ margin: '0 auto 12px', display: 'flex', justifyContent: 'center' }}>
            <Logo size={56} />
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 900, color: 'var(--accent-600)' }}>بارو</div>
          <div style={{ fontSize: '0.72rem', color: 'var(--ink-500)' }}>باربری پیاده</div>
          <h2 style={{ fontSize: '1.15rem', fontWeight: 800, margin: '24px 0 6px' }}>ورود به بارو</h2>
          <p style={{ fontSize: '0.82rem', color: 'var(--ink-700)', marginBottom: 24, lineHeight: 1.5 }}>
            برای ادامه شماره موبایل خود را وارد کنید
          </p>
          <div
            style={{
              fontSize: '0.72rem',
              fontWeight: 700,
              color: 'var(--ink-500)',
              letterSpacing: '0.08em',
              textAlign: 'right',
              marginBottom: 10,
            }}
          >
            شماره موبایل
          </div>
          <input
            className="input"
            type="tel"
            inputMode="numeric"
            placeholder="۰۹۱۲۳۴۵۶۷۸۹"
            value={toPersianDigits(phone)}
            onChange={(e) => setPhone(onlyDigits(e.target.value).slice(0, 11))}
            style={{
              direction: 'ltr',
              textAlign: 'left',
              width: '100%',
              padding: '14px 16px',
              background: 'var(--cream-100)',
              border: '1px solid var(--cream-300)',
              borderRadius: 8,
              fontFamily: 'Vazirmatn,sans-serif',
              fontSize: '0.95rem',
              fontWeight: 500,
              color: 'var(--ink-900)',
              outline: 'none',
            }}
          />
          <button
            onClick={handlePhoneSubmit}
            disabled={loading}
            style={{
              width: '100%',
              padding: 16,
              marginTop: 22,
              background: 'var(--accent-600)',
              color: 'var(--cream-50)',
              fontFamily: 'Vazirmatn,sans-serif',
              fontSize: '0.95rem',
              fontWeight: 700,
              border: 'none',
              borderRadius: 8,
              cursor: 'pointer',
            }}
          >
            {loading ? 'در حال ارسال…' : 'ارسال کد ←'}
          </button>
          <div style={{ marginTop: 24 }}>
            <button
              onClick={() => router.push('/courier-login')}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--accent-600)',
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: 'pointer',
                fontFamily: 'Vazirmatn,sans-serif',
              }}
            >
              ورود به عنوان پیک ›
            </button>
          </div>
          <div style={{ marginTop: 14, fontSize: '0.72rem', color: 'var(--ink-500)' }}>
            با ورود شما قوانین و شرایط بارو را می‌پذیرید
          </div>
        </>
      )}
      {step === 'otp' && (
        <>
          <div style={{ margin: '0 auto 18px', display: 'flex', justifyContent: 'center' }}>
            <Logo size={44} />
          </div>
          <h2 style={{ fontSize: '1.15rem', fontWeight: 800, marginBottom: 6 }}>تأیید شماره موبایل</h2>
          <p style={{ fontSize: '0.82rem', color: 'var(--ink-700)', marginBottom: 18, lineHeight: 1.5 }}>
            کد ارسال‌شده به{' '}
            <b style={{ fontWeight: 800, direction: 'ltr', unicodeBidi: 'embed' }}>
              {phone.slice(0, 4)}...{phone.slice(7)}
            </b>{' '}
            را وارد کنید
          </p>
          <div
            className="otp-row"
            dir="ltr"
            style={{ display: 'flex', gap: 8, justifyContent: 'center', margin: '20px 0' }}
          >
            {Array.from({ length: DIGITS }).map((_, i) => (
              <input
                key={i}
                ref={(el) => {
                  inputRefs.current[i] = el;
                }}
                type="tel"
                inputMode="numeric"
                autoComplete={i === 0 ? 'one-time-code' : 'off'}
                maxLength={1}
                onChange={(e) => handleDigit(i, e)}
                onKeyDown={(e) => handleOtpKey(i, e)}
                onFocus={(e) => e.target.select()}
                onPaste={handlePaste}
                style={{
                  width: 42,
                  height: 56,
                  border: `1.5px solid ${code[i] ? 'var(--accent-600)' : 'var(--cream-300)'}`,
                  borderRadius: 8,
                  background: 'var(--cream-50)',
                  fontSize: '1.4rem',
                  fontWeight: 800,
                  color: 'var(--ink-900)',
                  textAlign: 'center',
                  outline: 'none',
                }}
              />
            ))}
          </div>
          <button
            onClick={() => handleOtpSubmit()}
            disabled={code.length < DIGITS || loading}
            style={{
              width: '100%',
              padding: 16,
              background: code.length < DIGITS || loading ? 'var(--cream-300)' : 'var(--accent-600)',
              color: 'var(--cream-50)',
              fontFamily: 'Vazirmatn,sans-serif',
              fontSize: '0.95rem',
              fontWeight: 700,
              border: 'none',
              borderRadius: 8,
              cursor: code.length < DIGITS || loading ? 'not-allowed' : 'pointer',
            }}
          >
            {loading ? 'در حال تأیید…' : 'تأیید و ادامه ←'}
          </button>
          <button
            type="button"
            onClick={() => {
              setStep('phone');
              setCode('');
              setError('');
              submitting.current = false;
            }}
            style={{
              marginTop: 14,
              background: 'none',
              border: 'none',
              color: 'var(--ink-500)',
              fontSize: '0.78rem',
              fontWeight: 600,
              cursor: 'pointer',
              fontFamily: 'Vazirmatn,sans-serif',
            }}
          >
            تغییر شماره موبایل
          </button>
        </>
      )}
    </div>
  );
}
