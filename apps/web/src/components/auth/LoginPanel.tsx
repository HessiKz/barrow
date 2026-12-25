'use client';

import Link from 'next/link';
import { useRouter } from '@/lib/motion/navigation';
import { useQueryClient } from '@tanstack/react-query';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { toPersianDigits } from '@barrow/types';
import { LogoMark } from '@/components/brand/Logo';
import { CloseIcon } from '@/components/icons/v2';
import { VehicleIcon } from '@/components/ui/vehicle-icon';
import { courierPostLoginPath } from '@/lib/courier/kyc-draft';
import { resolvePostLoginPath } from '@/lib/auth/session-guard';
import { refreshAuthQueries } from '@/lib/auth/session-sync';
import { apiFetch, errorMessage, isApiError } from '@/lib/http/api';
import { LOGIN_SUCCESS_MS, LoginSuccess } from '@/components/auth/LoginSuccess';
import { prefersReducedMotion } from '@/lib/motion/animate';
import { ReferralLoginField, type RefGate } from '@/components/auth/ReferralLoginField';
import { normalizeReferralCode, REF_LOCK_KEY } from '@/lib/referral/code';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { OtpInput } from '@/components/ui/OtpInput';
import { SkyField } from '@/components/ui/sky-field';
import { toast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import styles from './auth.module.css';

type Variant = 'customer' | 'courier';
type Method = 'sms' | 'password';
type Step = 'form' | 'otp';

const ROLES: ReadonlyArray<{ value: Variant; label: string }> = [
  { value: 'customer', label: 'فرستنده' },
  { value: 'courier', label: 'سفیر' },
];

const RESEND_SECONDS = 60;
const PHONE_RE = /^09\d{9}$/;

/** Only same-site paths, never the sign-in pages themselves. */
export function safeNextPath(raw: string | null | undefined): string | null {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return null;
  if (raw === '/login' || raw.startsWith('/login?') || raw.startsWith('/courier-login')) return null;
  return raw;
}

function readNext(): string | null {
  if (typeof window === 'undefined') return null;
  return safeNextPath(new URLSearchParams(window.location.search).get('next'));
}

/**
 * One sign-in form for senders and couriers. Switching roles updates state in
 * place (no route navigation or remount) and keeps the URL in sync on page view.
 */
export function LoginPanel({
  variant,
  presentation = 'page',
  onComplete,
}: {
  variant: Variant;
  presentation?: 'page' | 'modal';
  onComplete?: (role: Variant) => void | Promise<void>;
}) {
  const [activeVariant, setActiveVariant] = useState<Variant>(variant);
  const isCourier = activeVariant === 'courier';
  const [method, setMethod] = useState<Method>('sms');
  const [step, setStep] = useState<Step>('form');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [linkLocked, setLinkLocked] = useState(false);
  const [refGate, setRefGate] = useState<RefGate | null>(null);
  const [error, setError] = useState('');
  const [smsBusy, setSmsBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resendUntil, setResendUntil] = useState(0);
  const [now, setNow] = useState(0);
  const [welcome, setWelcome] = useState(false);
  const submitting = useRef(false);
  // Leaving during the welcome (browser back) must not pull the person to the next page.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const router = useRouter();
  const queryClient = useQueryClient();
  const phoneRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLDivElement>(null);
  const roleRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    setActiveVariant(variant);
  }, [variant]);

  useEffect(() => {
    const fromURL = normalizeReferralCode(new URLSearchParams(window.location.search).get('ref') || '');
    let saved = fromURL;
    try {
      if (fromURL) window.localStorage.setItem(REF_LOCK_KEY, fromURL);
      else saved = normalizeReferralCode(window.localStorage.getItem(REF_LOCK_KEY) || '');
    } catch {
      /* storage blocked */
    }
    if (saved) {
      setReferralCode(saved);
      setLinkLocked(true);
    }
  }, []);

  // Resend countdown. The interval stops itself when it reaches zero.
  useEffect(() => {
    if (!resendUntil) return;
    const timer = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= resendUntil) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendUntil]);

  const secondsLeft = resendUntil ? Math.max(0, Math.ceil((resendUntil - now) / 1000)) : 0;

  useEffect(() => {
    if (step === 'otp') codeRef.current?.querySelector('input')?.focus();
  }, [step]);

  const selectVariant = (next: Variant) => {
    if (loading || next === activeVariant) return;
    setActiveVariant(next);
    setError('');
    setSmsBusy(false);
    if (presentation === 'page' && typeof window !== 'undefined') {
      const target = next === 'courier' ? '/courier-login' : '/login';
      const url = `${target}${window.location.search}${window.location.hash}`;
      if (`${window.location.pathname}${window.location.search}${window.location.hash}` !== url) {
        window.history.replaceState(window.history.state, '', url);
      }
    }
  };

  // Prevent pointer taps on the role switch from blurring a focused input (keeps mobile keyboard open).
  const keepInputFocus = (e: MouseEvent) => {
    const active = document.activeElement;
    if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
      e.preventDefault();
    }
  };

  const onRoleKeyDown = (e: KeyboardEvent, index: number) => {
    if (loading) return;
    // RTL: ArrowLeft moves forward (right -> left), ArrowRight moves back.
    let nextIdx: number | null = null;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') nextIdx = (index + 1) % ROLES.length;
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') nextIdx = (index - 1 + ROLES.length) % ROLES.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = ROLES.length - 1;
    if (nextIdx === null) return;
    e.preventDefault();
    roleRefs.current[nextIdx]?.focus();
    selectVariant(ROLES[nextIdx].value);
  };

  const roleBody = isCourier ? { role: 'courier' } : {};

  const referralPayload = () => {
    if (!refGate || !refGate.valid || !refGate.canApply) return '';
    return normalizeReferralCode(referralCode);
  };

  const clearStorageRef = () => {
    try {
      window.localStorage.removeItem(REF_LOCK_KEY);
    } catch {
      /* storage blocked */
    }
  };

  /** Shows the welcome now; resolves when it has been seen. The rest loads meanwhile. */
  const greet = () => {
    setWelcome(true);
    return new Promise<void>((resolve) =>
      window.setTimeout(resolve, prefersReducedMotion() ? 500 : LOGIN_SUCCESS_MS),
    );
  };

  const finishLogin = async (data: {
    user?: { role?: string };
    courier?: { kycStatus?: string; hasDocuments?: boolean; rejectionReason?: string | null } | null;
  }) => {
    clearStorageRef();
    const next = readNext();
    if (isCourier) {
      if (data?.user?.role === 'admin') {
        const seen = greet();
        await refreshAuthQueries(queryClient);
        await seen;
        if (!alive.current) return;
        if (onComplete) await onComplete('courier');
        router.replace(resolvePostLoginPath(next, 'admin', '/courier'));
        return;
      }
      if (data?.user?.role && data.user.role !== 'courier') {
        setError('این شماره حساب سفیر ندارد. از ورود فرستنده استفاده کنید.');
        submitting.current = false;
        return;
      }
      const seen = greet();
      let courier = data.courier;
      if (!courier) {
        try {
          const p = await apiFetch<{ kycStatus?: string; registrationComplete?: boolean; rejectionReason?: string | null }>(
            '/api/courier/profile',
          );
          courier = { kycStatus: p.kycStatus, hasDocuments: p.registrationComplete, rejectionReason: p.rejectionReason };
        } catch {
          courier = null;
        }
      }
      await refreshAuthQueries(queryClient);
      await seen;
      if (!alive.current) return;
      if (onComplete) await onComplete('courier');
      if (courier?.kycStatus === 'approved') {
        router.replace(resolvePostLoginPath(next, data?.user?.role ?? 'courier', '/courier'));
        return;
      }
      router.replace(courierPostLoginPath(courier));
      return;
    }
    const seen = greet();
    let hasName = true;
    let role: string | undefined = data?.user?.role;
    try {
      const me = await apiFetch<{ fullName?: string | null; role?: string }>('/api/auth/me');
      hasName = Boolean(me?.fullName);
      if (me?.role) role = me.role;
    } catch {
      hasName = true;
    }
    await refreshAuthQueries(queryClient);
    await seen;
    if (!alive.current) return;
    if (!hasName) {
      if (onComplete) await onComplete('customer');
      router.replace('/register');
      return;
    }
    if (onComplete) {
      await onComplete('customer');
      return;
    }
    router.replace(resolvePostLoginPath(next, role ?? 'customer', '/dashboard'));
  };

  const requestCode = async (): Promise<boolean> => {
    setError('');
    setSmsBusy(false);
    setLoading(true);
    try {
      await apiFetch('/api/otp/request', { json: { phone, purpose: 'login', ...roleBody } });
      setCode('');
      setResendUntil(Date.now() + RESEND_SECONDS * 1000);
      setNow(Date.now());
      setStep('otp');
      return true;
    } catch (e) {
      if (isApiError(e) && e.code === 'sms_busy') setSmsBusy(true);
      setError(errorMessage(e));
      return false;
    } finally {
      setLoading(false);
    }
  };

  const verifyCode = async (raw: string) => {
    if (raw.length < 6 || submitting.current) return;
    submitting.current = true;
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch('/api/otp/verify', {
        json: { phone, code: raw, purpose: 'login', ...roleBody, ...(referralPayload() ? { referralCode: referralPayload() } : {}) },
      });
      await finishLogin(data as Parameters<typeof finishLogin>[0]);
    } catch (e) {
      setWelcome(false);
      setError(errorMessage(e));
      setCode('');
      submitting.current = false;
    } finally {
      setLoading(false);
    }
  };

  const loginWithPassword = async () => {
    setError('');
    setLoading(true);
    submitting.current = true;
    try {
      const data = await apiFetch('/api/auth/password-login', {
        json: { phone, password, ...roleBody, ...(referralPayload() ? { referralCode: referralPayload() } : {}) },
      });
      await finishLogin(data as Parameters<typeof finishLogin>[0]);
    } catch (e) {
      setWelcome(false);
      setError(errorMessage(e));
      submitting.current = false;
    } finally {
      setLoading(false);
    }
  };

  const onFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!PHONE_RE.test(phone)) {
      setError('شماره موبایل معتبر نیست. مثل ۰۹۱۲۳۴۵۶۷۸۹ وارد کنید.');
      phoneRef.current?.focus();
      return;
    }
    if (method === 'password') {
      if (!password) {
        setError('رمز عبور را وارد کنید.');
        return;
      }
      void loginWithPassword();
      return;
    }
    void requestCode();
  };

  const onOtpSubmit = (e?: FormEvent) => {
    e?.preventDefault();
    void verifyCode(code);
  };

  const changeMethod = (next: Method) => {
    setMethod(next);
    setError('');
    setSmsBusy(false);
    setPassword('');
  };

  const goBackToForm = () => {
    setStep('form');
    setCode('');
    setError('');
    setSmsBusy(false);
    submitting.current = false;
  };

  const resend = async () => {
    if (secondsLeft > 0 || loading) return;
    if (await requestCode()) toast.success('کد دوباره ارسال شد');
  };

  // The sms_busy message already says to use the password, so the error stays on screen.
  const useSmsBusyFallback = () => {
    setSmsBusy(false);
    setStep('form');
    setMethod('password');
  };

  const modal = presentation === 'modal';
  const mmss = `${String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:${String(secondsLeft % 60).padStart(2, '0')}`;

  const errorBox = error ? (
    <div className={styles.error} role="alert">
      <span>{error}</span>
    </div>
  ) : null;

  const customerTitle = modal ? 'ورود به بارو' : 'به بارو خوش آمدید';
  const titleNode = (
    <span className={styles.titleStack}>
      <span className={cn(styles.titleItem, !isCourier && styles.titleActive)} aria-hidden={isCourier || undefined}>
        {customerTitle}
      </span>
      <span className={cn(styles.titleItem, isCourier && styles.titleActive)} aria-hidden={!isCourier || undefined}>
        ورود سفیر
      </span>
    </span>
  );

  const sceneNode = modal ? undefined : (
    <div className={styles.sceneStage} data-role={activeVariant} aria-hidden="true">
      <span className={cn(styles.sceneItem, styles.sceneCustomer, !isCourier && styles.sceneActive)}>
        <VehicleIcon tier="hand_cart" tone="sky" size={88} />
      </span>
      <span className={cn(styles.sceneItem, styles.sceneCourier, isCourier && styles.sceneActive)}>
        <VehicleIcon tier="dolly" tone="sky" size={88} />
      </span>
    </div>
  );

  return (
    <div className={styles.panel} data-presentation={presentation} data-role={activeVariant}>
      {welcome ? <LoginSuccess courier={isCourier} modal={modal} /> : null}
      {step === 'form' ? (
        <>
          <SkyField
            shared={!modal}
            height={modal ? 170 : 360}
            titleSize={modal ? 23 : 32}
            title={titleNode}
            actions={
              modal ? undefined : (
                <Link href="/dashboard" className="ui-iconbtn ui-iconbtn--ghost" aria-label="بستن">
                  <CloseIcon size={24} />
                </Link>
              )
            }
            className={modal ? undefined : styles.sky}
            scene={sceneNode}
            sceneAlign="left"
          >
            {!modal ? <span className={styles.logo} aria-hidden="true"><LogoMark height={74} /></span> : null}
          </SkyField>

          <form key="form" className={styles.form} onSubmit={onFormSubmit} noValidate>
            <div
              className={cn(styles.roleSwitch, loading && styles.roleSwitchDisabled)}
              role="radiogroup"
              aria-label="نوع حساب"
              aria-disabled={loading || undefined}
              style={{ '--i': isCourier ? 1 : 0 } as CSSProperties}
            >
              <span className={styles.roleThumb} aria-hidden="true" />
              {ROLES.map((r, index) => {
                const active = activeVariant === r.value;
                return (
                  <button
                    key={r.value}
                    ref={(el) => {
                      roleRefs.current[index] = el;
                    }}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    tabIndex={active ? 0 : -1}
                    disabled={loading}
                    className={cn(styles.roleOption, active && styles.roleOptionActive)}
                    onMouseDown={keepInputFocus}
                    onClick={() => selectVariant(r.value)}
                    onKeyDown={(e) => onRoleKeyDown(e, index)}
                  >
                    {r.label}
                  </button>
                );
              })}
            </div>

            <Field
              label={isCourier ? 'شماره موبایل سفیر' : 'شمارهٔ موبایل'}
              hint={method === 'sms' ? 'کد ورود برایتان پیامک می‌شود.' : 'شماره موبایل و رمز عبورتان را وارد کنید.'}
            >
              <PhoneInput
                ref={phoneRef}
                autoFocus={!modal}
                grouped
                value={phone}
                onChange={(v) => setPhone(v.slice(0, 11))}
                autoComplete="tel"
                inputMode="numeric"
                enterKeyHint="next"
              />
            </Field>

            {method === 'password' ? (
              <Field label="رمز عبور">
                <Input
                  type="password"
                  autoComplete="current-password"
                  placeholder="رمز عبور"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>
            ) : null}

            <ReferralLoginField
              value={referralCode}
              linkLocked={linkLocked}
              onChange={setReferralCode}
              onGate={setRefGate}
            />

            {errorBox}

            {smsBusy ? (
              // Only one primary action while SMS is busy: switch to the password form.
              <Button size="lg" block onClick={useSmsBusyFallback}>
                ورود با رمز عبور
              </Button>
            ) : (
              <Button type="submit" size="lg" block loading={loading}>
                {method === 'sms' ? 'دریافت کد' : 'ورود'}
              </Button>
            )}
            <Button variant="ghost" className={styles.methodToggle} onClick={() => changeMethod(method === 'sms' ? 'password' : 'sms')}>
              {method === 'sms' ? 'ورود با رمز' : 'ورود با کد پیامکی'}
            </Button>
          </form>

          <footer className={styles.footer}>
            <p className={cn(styles.terms, isCourier && styles.termsHidden)} aria-hidden={isCourier || undefined}>
              با ورود،{' '}
              <Link href="/customer/terms" tabIndex={isCourier ? -1 : undefined}>
                قوانین بارو
              </Link>{' '}
              را می‌پذیرید.
            </p>
          </footer>
        </>
      ) : (
        <>
          <SkyField
            shared={!modal}
            height={modal ? 150 : 250}
            titleSize={modal ? 23 : 28}
            title="کد را وارد کنید"
            barTitle={modal ? undefined : 'کد ورود'}
            backHref={undefined}
            onBack={goBackToForm}
            lead={
              <>
                به شمارهٔ{' '}
                <span className={styles.phoneEcho}>{toPersianDigits(phone)}</span> فرستادیم.
              </>
            }
          >
            <div className={styles.skyAction}>
              <Button variant="white" size="sm" onClick={goBackToForm}>
                تغییر شماره
              </Button>
            </div>
          </SkyField>

          <form key="otp" className={styles.form} onSubmit={onOtpSubmit} noValidate>
            <div ref={codeRef}>
              <OtpInput
                label="کد تأیید"
                value={code}
                onChange={setCode}
                onComplete={(v) => void verifyCode(v)}
                disabled={loading}
                invalid={Boolean(error)}
              />
            </div>

            <p className={styles.timer} aria-live="off">
              {secondsLeft > 0 ? (
                <>ارسال دوباره تا <span className={styles.countdown}>{toPersianDigits(mmss)}</span></>
              ) : (
                <button type="button" className={`${styles.textButton} ${styles.resend}`} onClick={() => void resend()} disabled={loading}>
                  ارسال دوباره کد
                </button>
              )}
            </p>

            {errorBox}

            <Button type="submit" size="lg" block loading={loading} disabled={code.length < 6}>
              ورود
            </Button>
          </form>
        </>
      )}
    </div>
  );
}
