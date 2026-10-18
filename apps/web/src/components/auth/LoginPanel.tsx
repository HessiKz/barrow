'use client';

import { useRouter } from '@/lib/motion/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { fromPersianDigits, toPersianDigits } from '@barrow/types';
import { Logo } from '@/components/brand/Logo';
import { courierPostLoginPath } from '@/lib/courier/kyc-draft';
import { StepTransition } from '@/components/motion/StepTransition';
import { refreshAuthQueries } from '@/lib/auth/session-sync';
import { userErrorFa } from '@/lib/i18n/user-error';
import { ReferralLoginField, type RefGate } from '@/components/auth/ReferralLoginField';
import { normalizeReferralCode, REF_LOCK_KEY } from '@/lib/referral/code';

type Variant = 'customer' | 'courier';
type Method = 'sms' | 'password';
type Step = 'form' | 'otp';

const DIGITS = 6;

function onlyDigits(value: string) {
  return fromPersianDigits(value)
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[^0-9]/g, '');
}

export function LoginPanel({
  variant,
  presentation = 'page',
  onComplete,
}: {
  variant: Variant;
  presentation?: 'page' | 'modal';
  onComplete?: () => void | Promise<void>;
}) {
  const isCourier = variant === 'courier';
  const [method, setMethod] = useState<Method>('sms');
  const [step, setStep] = useState<Step>('form');
  const [stepDir, setStepDir] = useState<1 | -1>(1);
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [linkLocked, setLinkLocked] = useState(false);
  const [refGate, setRefGate] = useState<RefGate | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const submitting = useRef(false);
  const router = useRouter();
  const queryClient = useQueryClient();

  useEffect(() => {
    const fromURL = normalizeReferralCode(new URLSearchParams(window.location.search).get('ref') || '');
    const saved = fromURL || normalizeReferralCode(window.localStorage.getItem(REF_LOCK_KEY) || '');
    if (fromURL) window.localStorage.setItem(REF_LOCK_KEY, fromURL);
    if (saved) {
      setReferralCode(saved);
      setLinkLocked(true);
    }
  }, []);

  const title = isCourier ? 'ورود سفیران بارو' : 'ورود به بارو';
  const tag = isCourier ? 'ورود سفیر' : 'ورود فرستنده';
  const switchHref = isCourier ? '/login' : '/courier-login';
  const switchLabel = isCourier ? 'ورود به عنوان فرستنده' : 'ورود به عنوان سفیر';

  const goOtp = () => {
    setStepDir(1);
    setStep('otp');
  };
  const goForm = () => {
    setStepDir(-1);
    setStep('form');
    setCode('');
    setError('');
    submitting.current = false;
  };

  const chooseMethod = (next: Method) => {
    setMethod(next);
    setError('');
    setPassword('');
    if (step === 'otp') goForm();
  };

  const referralPayload = () => {
    if (!refGate || refGate.locked || !refGate.canApply) return '';
    return normalizeReferralCode(referralCode);
  };

  const finishLogin = async (data: {
    user?: { role?: string };
    courier?: { kycStatus?: string; hasDocuments?: boolean; rejectionReason?: string | null } | null;
  }) => {
    try {
      window.localStorage.removeItem(REF_LOCK_KEY);
    } catch {
      /* ignore */
    }
    if (isCourier) {
      if (data?.user?.role === 'admin') {
        await refreshAuthQueries(queryClient);
        router.replace('/courier');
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
      await refreshAuthQueries(queryClient);
      router.replace(courierPostLoginPath(courier));
      return;
    }
    try {
      const me = await (await fetch('/api/auth/me')).json();
      if (!me?.fullName) {
        await refreshAuthQueries(queryClient);
        router.replace('/register');
        await onComplete?.();
        return;
      }
    } catch {
      /* ignore */
    }
    await refreshAuthQueries(queryClient);
    if (onComplete) {
      await onComplete();
      return;
    }
    router.replace('/dashboard');
  };

  const handleSmsSubmit = async () => {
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
        body: JSON.stringify({
          phone,
          purpose: 'login',
          ...(isCourier ? { role: 'courier' } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(userErrorFa(data.error ?? 'خطا در ارسال کد'));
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

  const handlePasswordSubmit = async () => {
    if (!/^09\d{9}$/.test(phone)) {
      setError('شماره موبایل معتبر نیست');
      return;
    }
    if (!password) {
      setError('رمز عبور را وارد کنید');
      return;
    }
    setError('');
    setLoading(true);
    submitting.current = true;
    try {
      const res = await fetch('/api/auth/password-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone,
          password,
          ...(isCourier ? { role: 'courier' } : {}),
          ...(referralPayload() ? { referralCode: referralPayload() } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(userErrorFa(data.error ?? 'ورود ناموفق بود'));
        submitting.current = false;
        return;
      }
      await finishLogin(data);
    } catch {
      setError('ارتباط با سرور برقرار نشد');
      submitting.current = false;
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
        body: JSON.stringify({
          phone,
          code: finalCode,
          purpose: 'login',
          ...(isCourier ? { role: 'courier' } : {}),
          ...(referralPayload() ? { referralCode: referralPayload() } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(userErrorFa(data.error ?? 'کد نادرست است'));
        submitting.current = false;
        return;
      }
      await finishLogin(data);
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
        {step === 'form' ? (
          <>
            <div className="bx-auth-brand">
              <Logo size={presentation === 'modal' ? 88 : 116} />
              <div className="bx-auth-brand-name">بارو</div>
              <div className="bx-auth-brand-tag">{tag}</div>
            </div>
            <h1 className="bx-auth-title" id={presentation === 'modal' ? 'bx-login-dialog-title' : undefined}>{title}</h1>
            <div className="bx-auth-modes" role="tablist" aria-label="روش ورود">
              <button
                type="button"
                role="tab"
                aria-selected={method === 'sms'}
                className={`bx-auth-mode${method === 'sms' ? ' is-active' : ''}`}
                onClick={() => chooseMethod('sms')}
              >
                ورود با پیامک
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={method === 'password'}
                className={`bx-auth-mode${method === 'password' ? ' is-active' : ''}`}
                onClick={() => chooseMethod('password')}
              >
                ورود با رمز عبور
              </button>
            </div>
            <p className="bx-auth-sub">
              {method === 'sms'
                ? 'شماره موبایل خود را وارد کنید تا کد تأیید برایتان ارسال شود.'
                : 'شماره موبایل و رمز عبوری که در حساب‌تان تنظیم کرده‌اید را وارد کنید.'}
            </p>
            <label className="bx-auth-label" htmlFor={`${variant}-phone`}>
              شماره موبایل
            </label>
            <input
              id={`${variant}-phone`}
              className="bx-auth-input"
              type="tel"
              inputMode="numeric"
              autoComplete="tel"
              placeholder="۰۹۱۲۳۴۵۶۷۸۹"
              value={toPersianDigits(phone)}
              onChange={(e) => setPhone(onlyDigits(e.target.value).slice(0, 11))}
              style={{ direction: 'ltr', textAlign: 'left' }}
            />
            <ReferralLoginField
              phone={phone}
              value={referralCode}
              linkLocked={linkLocked}
              onChange={setReferralCode}
              onGate={setRefGate}
            />
            {method === 'password' ? (
              <>
                <label className="bx-auth-label" htmlFor={`${variant}-password`} style={{ marginTop: 12 }}>
                  رمز عبور
                </label>
                <input
                  id={`${variant}-password`}
                  className="bx-auth-input"
                  type="password"
                  autoComplete="current-password"
                  placeholder="رمز عبور"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handlePasswordSubmit();
                  }}
                />
                <button type="button" className="bx-auth-cta" onClick={handlePasswordSubmit} disabled={loading}>
                  {loading ? 'در حال ورود…' : 'ورود'}
                </button>
                <p className="bx-auth-muted">اگر هنوز رمز نگذاشته‌اید، یک‌بار با پیامک وارد شوید و از تنظیمات رمز بسازید.</p>
              </>
            ) : (
              <button type="button" className="bx-auth-cta" onClick={handleSmsSubmit} disabled={loading}>
                {loading ? 'در حال ارسال…' : 'ارسال کد تأیید'}
              </button>
            )}
            <div style={{ textAlign: 'center' }}>
              <button type="button" className="bx-auth-link" onClick={() => router.push(switchHref)}>
                {switchLabel}
              </button>
            </div>
            {!isCourier ? <p className="bx-auth-muted">با ورود، قوانین و شرایط بارو را می‌پذیرید.</p> : null}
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
            <ReferralLoginField
              phone={phone}
              value={referralCode}
              linkLocked={linkLocked}
              onChange={setReferralCode}
              onGate={setRefGate}
            />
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
            <div style={{ textAlign: 'center' }}>
              <button type="button" className="bx-auth-ghost" onClick={goForm}>
                تغییر شماره موبایل
              </button>
            </div>
          </>
        )}
      </StepTransition>
    </div>
  );
}
