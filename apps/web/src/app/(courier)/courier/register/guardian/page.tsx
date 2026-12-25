'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@/lib/motion/navigation';
import { apiFetch, isApiError, errorMessage } from '@/lib/http/api';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { OtpInput } from '@/components/ui/OtpInput';
import { SuccessCheck } from '@/components/ui/success-check';
import { useMe } from '@/lib/auth/me';
import { CaptureStudio, type CaptureStep } from '@/components/courier/CaptureStudio';
import { UploadMeter } from '@/components/courier/UploadMeter';
import { RegisterScreen, StepNotice, WhyNote, type RegisterStepKey } from '@/components/courier/CourierRegisterShell';
import { loadCourierKycDraft, loadGuardianDraft, saveCourierKycDraft, saveGuardianDraft } from '@/lib/courier/kyc-draft';
import { extensionForBlob, kycErrorFa, uploadGuardianLetter } from '@/lib/courier/kyc-media';
import { guardianPhoneError, normalizeMobile } from '@/lib/courier/kyc-rules';
import { isValidIranianNationalId } from '@/lib/courier/kyc-draft';
import { latinDigits, persianDigits } from '@/lib/courier/jalali';
import { COURIER_PROFILE_KEY, getCourierProfile } from '@/lib/courier/register-api';
import styles from './guardian.module.css';

const STEPS: RegisterStepKey[] = ['identity', 'guardian', 'documents', 'terms'];
/** The server accepts a verified guardian code for 30 minutes. */
const OTP_VALID_MS = 30 * 60 * 1000;
const RESEND_AFTER_S = 60;

const LETTER_STEP: CaptureStep = {
  id: 'guardian_letter',
  title: 'رضایت‌نامهٔ امضاشده',
  reason: 'اگر رضایت‌نامهٔ امضاشدهٔ ولی یا سرپرست را دارید، عکس آن را بگیرید. بررسی‌کننده آن را همراه پرونده می‌بیند.',
  hint: 'برگه را داخل کادر مستطیلی قرار دهید. متن باید خوانا باشد.',
  shape: 'rect',
  facing: 'environment',
};

export default function CourierGuardianStep() {
  const router = useRouter();
  const me = useMe();
  const profileQ = useQuery({ queryKey: COURIER_PROFILE_KEY, queryFn: getCourierProfile });
  const [ready, setReady] = useState(false);
  const [fullName, setFullName] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [mobile, setMobile] = useState('');
  const [code, setCode] = useState('');
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [verifiedAt, setVerifiedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [letterUrl, setLetterUrl] = useState<string | undefined>();
  const [letterBlob, setLetterBlob] = useState<Blob | null>(null);
  const [letterPct, setLetterPct] = useState(0);
  const [letterErr, setLetterErr] = useState('');
  const [uploading, setUploading] = useState(false);
  const [studio, setStudio] = useState(false);
  const [busy, setBusy] = useState<'' | 'send' | 'verify'>('');
  const [error, setError] = useState('');
  const [touched, setTouched] = useState(false);

  const profile = profileQ.data;
  useEffect(() => {
    if (!profileQ.isSuccess || ready) return;
    const draft = loadCourierKycDraft();
    if (!(draft?.fullName || profile?.fullName) || !(draft?.birthDate || profile?.birthDate)) {
      router.replace('/courier/register/kyc');
      return;
    }
    const g = draft?.guardian ?? loadGuardianDraft(profile?.phone);
    setFullName(g?.guardianFullName ?? '');
    setNationalId(g?.guardianNationalId ?? '');
    setMobile(g?.guardianMobile ?? '');
    if (g?.otpVerified) {
      // No timestamp means it cannot be trusted any more: ask for a new code.
      setVerifiedAt(g.otpVerifiedAt ?? 0);
    }
    setLetterUrl(g?.letterUrl);
    setReady(true);
  }, [router, profileQ.isSuccess, profile, ready]);

  // Keep what is typed, so leaving and coming back loses nothing.
  useEffect(() => {
    if (!ready || (!fullName && !mobile && !nationalId)) return;
    const guardian = {
      guardianFullName: fullName,
      guardianNationalId: nationalId || undefined,
      guardianMobile: mobile,
      otpVerified: verifiedAt !== null,
      otpVerifiedAt: verifiedAt ?? undefined,
      letterUrl,
    };
    saveCourierKycDraft({ guardian });
    if (profile?.phone) saveGuardianDraft(profile.phone, guardian);
  }, [ready, fullName, nationalId, mobile, verifiedAt, letterUrl, profile?.phone]);

  // Ticks the resend countdown and the 30-minute window.
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const verifiedExpired = verifiedAt !== null && now - verifiedAt > OTP_VALID_MS;
  const verified = verifiedAt !== null && !verifiedExpired;
  const resendIn = sentAt ? Math.max(0, RESEND_AFTER_S - Math.floor((now - sentAt) / 1000)) : 0;
  const mobileError = touched || mobile.length === 11 ? guardianPhoneError(mobile, me.data?.phone) : null;
  const nameError = touched && fullName.trim().length < 3 ? 'نام ولی یا سرپرست را کامل وارد کنید' : '';
  const nidDigits = latinDigits(nationalId).replace(/\D/g, '');
  const nidError = nidDigits && !isValidIranianNationalId(nidDigits) ? 'کد ملی سرپرست درست نیست' : '';

  const sendCode = async () => {
    setError('');
    const normalized = normalizeMobile(mobile);
    if (!normalized || guardianPhoneError(mobile, me.data?.phone)) {
      setTouched(true);
      return;
    }
    setBusy('send');
    try {
      await apiFetch('/api/otp/request', {
        json: { phone: normalized, purpose: 'guardian_consent', role: 'courier' },
      });
      setSentAt(Date.now());
      setCode('');
      setVerifiedAt(null);
    } catch (e) {
      if (isApiError(e) && e.code === 'sms_busy') setError('پیامک‌ها برای امروز زیاد شده است. کمی بعد دوباره امتحان کنید.');
      else setError(errorMessage(e));
    } finally {
      setBusy('');
    }
  };

  const verifyCode = async (value: string) => {
    const normalized = normalizeMobile(mobile);
    if (!normalized || value.length < 6) return;
    setError('');
    setBusy('verify');
    try {
      await apiFetch('/api/otp/verify', {
        json: { phone: normalized, code: value, purpose: 'guardian_consent', role: 'courier' },
      });
      setVerifiedAt(Date.now());
    } catch (e) {
      setCode('');
      setError(isApiError(e) && e.status === 401 ? 'کد نادرست است. دوباره وارد کنید.' : errorMessage(e));
    } finally {
      setBusy('');
    }
  };

  const uploadLetter = async (blob: Blob) => {
    setLetterErr('');
    setLetterBlob(blob);
    setUploading(true);
    setLetterPct(0);
    try {
      const { url } = await uploadGuardianLetter(blob, `guardian_letter.${extensionForBlob(blob)}`, setLetterPct);
      setLetterUrl(url);
      setLetterPct(100);
    } catch (e) {
      setLetterErr(kycErrorFa(e));
    } finally {
      setUploading(false);
    }
  };

  const canContinue = !nameError && fullName.trim().length >= 3 && !mobileError && verified && !nidError && !uploading;

  const next = () => {
    setTouched(true);
    if (!canContinue) {
      if (!verified) setError('کد تأیید موبایل سرپرست را وارد کنید');
      return;
    }
    saveCourierKycDraft({
      guardian: {
        guardianFullName: fullName.trim(),
        guardianNationalId: nidDigits || undefined,
        guardianMobile: normalizeMobile(mobile) ?? mobile,
        otpVerified: true,
        otpVerifiedAt: verifiedAt ?? Date.now(),
        letterUrl,
      },
    });
    router.push('/courier/register/documents');
  };

  if (!ready) {
    return (
      <RegisterScreen title="تأیید سرپرست" steps={STEPS} current="guardian" backHref="/courier/register/kyc">
        <div className={styles.skeleton} aria-hidden="true" />
      </RegisterScreen>
    );
  }

  return (
    <RegisterScreen
      title="تأیید ولی یا سرپرست"
      lead="شما بین ۱۵ تا ۱۷ سال دارید. برای ثبت‌نام، یکی از ولی‌ها یا سرپرستان قانونی شما باید تأیید کند."
      steps={STEPS}
      current="guardian"
      backHref="/courier/register/kyc"
      footer={
        <Button size="lg" block onClick={next} disabled={uploading || busy !== ''}>
          ادامه به مدارک
        </Button>
      }
    >
      {error ? <StepNotice>{error}</StepNotice> : null}
      {verifiedExpired ? (
        <StepNotice tone="info">کد تأیید سرپرست بیش از ۳۰ دقیقه پیش بود. برای ادامه دوباره کد بگیرید.</StepNotice>
      ) : null}

      <Field label="نام و نام خانوادگی ولی یا سرپرست" error={nameError || undefined}>
        <Input value={fullName} autoComplete="off" maxLength={100} onChange={(e) => setFullName(e.target.value)} />
      </Field>

      <Field label="کد ملی ولی یا سرپرست" optional error={nidError || undefined} hint="اگر وارد کنید، با کد ملی او تطبیق داده می‌شود.">
        <Input
          value={persianDigits(nidDigits)}
          inputMode="numeric"
          dir="ltr"
          autoComplete="off"
          onChange={(e) => setNationalId(latinDigits(e.target.value).replace(/\D/g, '').slice(0, 10))}
        />
      </Field>

      <Field label="موبایل ولی یا سرپرست" error={mobileError || undefined} hint="کد تأیید به این شماره پیامک می‌شود.">
        <PhoneInput
          value={mobile}
          disabled={verified}
          onChange={(v) => setMobile(v)}
          onBlur={() => setTouched(true)}
        />
      </Field>

      {!verified ? (
        <div className={styles.otp}>
          {sentAt === null ? (
            <Button
              variant="secondary"
              size="lg"
              block
              loading={busy === 'send'}
              disabled={!normalizeMobile(mobile) || Boolean(mobileError)}
              onClick={sendCode}
            >
              ارسال کد تأیید به سرپرست
            </Button>
          ) : (
            <>
              <p className={styles.sentNote} role="status">
                کد به {persianDigits(normalizeMobile(mobile) ?? '')} فرستاده شد. کد شش‌رقمی را وارد کنید.
              </p>
              <OtpInput
                value={code}
                onChange={setCode}
                onComplete={(v) => void verifyCode(v)}
                disabled={busy === 'verify'}
                label="کد تأیید سرپرست"
              />
              <div className={styles.resendRow}>
                {resendIn > 0 ? (
                  <span className={styles.resendWait}>ارسال دوباره تا {persianDigits(resendIn)} ثانیهٔ دیگر</span>
                ) : (
                  <button type="button" className={styles.linkBtn} onClick={sendCode} disabled={busy !== ''}>
                    ارسال دوباره کد
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className={styles.verified}>
          <SuccessCheck size={44} label="" />
          <span>موبایل سرپرست تأیید شد</span>
        </div>
      )}
      <WhyNote>
        طبق قوانین بارو، سفیر زیر ۱۸ سال فقط با رضایت سرپرست ثبت‌نام می‌کند. کد فقط برای همین تأیید است و به هیچ‌کس دیگری داده نمی‌شود.
      </WhyNote>

      <div className={styles.letter}>
        <h2 className={styles.letterTitle}>رضایت‌نامهٔ امضاشده (اختیاری)</h2>
        <WhyNote>اگر برگهٔ امضاشده دارید، عکس آن کمک می‌کند بررسی سریع‌تر انجام شود.</WhyNote>
        {letterUrl && !uploading ? (
          <div className={styles.letterDone}>
            <span>رضایت‌نامه ثبت شد</span>
            <button type="button" className={styles.linkBtn} onClick={() => setStudio(true)}>
              عکس دیگری بگیرید
            </button>
          </div>
        ) : null}
        {uploading || letterErr ? (
          <UploadMeter
            value={letterPct}
            label="در حال ارسال رضایت‌نامه"
            error={letterErr || undefined}
            onRetry={letterBlob ? () => void uploadLetter(letterBlob) : undefined}
          />
        ) : null}
        {!letterUrl || letterErr ? (
          <Button variant="outline" block disabled={uploading} onClick={() => setStudio(true)}>
            گرفتن عکس رضایت‌نامه
          </Button>
        ) : null}
      </div>

      <CaptureStudio
        open={studio}
        steps={[LETTER_STEP]}
        onClose={() => setStudio(false)}
        onComplete={(files) => {
          const blob = files.guardian_letter;
          if (blob) void uploadLetter(blob);
        }}
      />
    </RegisterScreen>
  );
}
