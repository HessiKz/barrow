'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@/lib/motion/navigation';
import { apiFetch, errorMessage } from '@/lib/http/api';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Segmented } from '@/components/ui/segmented';
import { VehicleIcon } from '@/components/ui/vehicle-icon';
import { JalaliDatePicker } from '@/components/courier/JalaliDatePicker';
import { RegisterScreen, StepNotice, WhyNote, type RegisterStepKey } from '@/components/courier/CourierRegisterShell';
import { isValidIranianNationalId, loadCourierKycDraft, loadGuardianDraft, saveCourierKycDraft } from '@/lib/courier/kyc-draft';
import { ageBandOf } from '@/lib/courier/kyc-rules';
import { latinDigits, persianDigits } from '@/lib/courier/jalali';
import { COURIER_PROFILE_KEY, TIER_CHOICES, getCourierProfile, type CourierProfile, type CourierTierKey } from '@/lib/courier/register-api';
import { cn } from '@/lib/utils';
import styles from './identity.module.css';

const STEPS_ADULT: RegisterStepKey[] = ['identity', 'documents', 'terms'];
const STEPS_MINOR: RegisterStepKey[] = ['identity', 'guardian', 'documents', 'terms'];

type IdMode = 'national' | 'foreign';

export default function CourierRegisterIdentity() {
  const router = useRouter();
  const qc = useQueryClient();
  const profileQ = useQuery({ queryKey: COURIER_PROFILE_KEY, queryFn: getCourierProfile, staleTime: 0 });
  const profile = profileQ.data;

  const [name, setName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [idMode, setIdMode] = useState<IdMode>('national');
  const [nationalId, setNationalId] = useState('');
  const [foreignCode, setForeignCode] = useState('');
  const [tier, setTier] = useState<CourierTierKey>('two_wheel');
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [serverError, setServerError] = useState('');
  const [ready, setReady] = useState(false);
  // Read once, before this page writes its own: true when this browser was already registering.
  const hadDraft = useRef<boolean | null>(null);
  if (hadDraft.current === null && typeof window !== 'undefined') hadDraft.current = Boolean(loadCourierKycDraft());

  // Restore what the person typed before: the draft first, then the saved profile.
  useEffect(() => {
    if (!profileQ.isSuccess || ready) return;
    const draft = loadCourierKycDraft();
    // Only fill what the person has not typed yet: the form can be used before the profile arrives.
    const nid = draft?.nationalIdNumber || profile?.nationalIdNumber || '';
    const fid = draft?.foreignNationalCode || profile?.foreignNationalCode || '';
    setName((prev) => prev || draft?.fullName || profile?.fullName || '');
    setBirthDate((prev) => prev || draft?.birthDate || profile?.birthDate || '');
    setNationalId((prev) => prev || nid);
    setForeignCode((prev) => prev || fid);
    if (!nid && fid) setIdMode((prev) => (prev === 'national' ? 'foreign' : prev));
    setTier((prev) => (prev === 'two_wheel' ? ((draft?.tier || profile?.tier || prev) as CourierTierKey) : prev));
    setReady(true);
  }, [profileQ.isSuccess, profile, ready]);

  // Keep what is typed, so a reload or the back button loses nothing.
  useEffect(() => {
    if (!ready || (!name && !birthDate && !nationalId && !foreignCode)) return;
    saveCourierKycDraft({ fullName: name, birthDate, nationalIdNumber: nationalId, foreignNationalCode: foreignCode, tier });
  }, [ready, name, birthDate, nationalId, foreignCode, tier]);

  // Approved or already submitted couriers do not belong on this form.
  useEffect(() => {
    if (!profile) return;
    if (profile.kycStatus === 'approved') router.replace('/courier');
    else if (profile.kycStatus === 'pending' && profile.submitted) router.replace('/courier/kyc/pending');
    else if (profile.kycStatus === 'needs_in_person_review') router.replace('/courier/kyc/pending');
    // Coming back later with this step already saved: open the step that is missing.
    else if (
      profile.kycStatus === 'pending' &&
      profile.birthDate &&
      (profile.nationalIdNumber || profile.foreignNationalCode) &&
      !hadDraft.current
    ) {
      hadDraft.current = true;
      const minor = ageBandOf(profile.birthDate).band === 'minor';
      const guardian = loadGuardianDraft(profile.phone);
      router.replace(
        minor && !guardian?.otpVerified
          ? '/courier/register/guardian'
          : profile.registrationComplete
            ? '/courier/register/terms'
            : '/courier/register/documents',
      );
    }
  }, [profile, router]);

  const nid = latinDigits(nationalId).replace(/\D/g, '').slice(0, 10);
  const birth = useMemo(() => ageBandOf(birthDate), [birthDate]);

  const nameError = touched.name && name.trim().length < 3 ? 'نام و نام خانوادگی را کامل وارد کنید' : '';
  const idError =
    touched.id && idMode === 'national' && !isValidIranianNationalId(nid)
      ? nid.length === 0
        ? 'کد ملی را وارد کنید'
        : 'کد ملی درست نیست. ۱۰ رقم را دوباره بررسی کنید'
      : touched.id && idMode === 'foreign' && latinDigits(foreignCode).trim().length < 5
        ? 'کد اتباع را کامل وارد کنید'
        : '';
  const birthError = touched.birth && !birthDate ? 'تاریخ تولد را انتخاب کنید' : '';

  const blocked = birth.band === 'blocked' || birth.band === 'too_old';
  const valid =
    name.trim().length >= 3 &&
    Boolean(birthDate) &&
    !blocked &&
    birth.band !== 'unknown' &&
    (idMode === 'national' ? isValidIranianNationalId(nid) : latinDigits(foreignCode).trim().length >= 5);

  const save = useMutation({
    mutationFn: async () => {
      const body = {
        fullName: name.trim(),
        tier,
        nationalIdNumber: idMode === 'national' ? nid : null,
        foreignNationalCode: idMode === 'foreign' ? latinDigits(foreignCode).trim() : null,
        birthDate,
      };
      await apiFetch('/api/courier/kyc/identity', { json: body });
      return body;
    },
    onSuccess: async (body) => {
      saveCourierKycDraft({
        fullName: body.fullName,
        nationalIdNumber: body.nationalIdNumber ?? '',
        foreignNationalCode: body.foreignNationalCode ?? '',
        tier,
        birthDate,
      });
      // The next step reads the profile from cache: put what was just saved there before moving on,
      // or the documents step sees no national ID and sends the person back here.
      qc.setQueryData<CourierProfile | null>(COURIER_PROFILE_KEY, (old) => ({
        ...(old ?? ({} as CourierProfile)),
        fullName: body.fullName,
        tier: body.tier,
        nationalIdNumber: body.nationalIdNumber,
        foreignNationalCode: body.foreignNationalCode,
      }));
      void qc.invalidateQueries({ queryKey: COURIER_PROFILE_KEY });
      router.push(birth.band === 'minor' ? '/courier/register/guardian' : '/courier/register/documents');
    },
    onError: (e) => setServerError(errorMessage(e)),
  });

  const submit = () => {
    setServerError('');
    setTouched({ name: true, id: true, birth: true });
    if (!valid || save.isPending) return;
    save.mutate();
  };

  if (profileQ.isPending) {
    return (
      <RegisterScreen title="اطلاعات هویتی" steps={STEPS_ADULT} current="identity" backHref="/courier/profile">
        <div className={styles.skeleton} aria-hidden="true" />
      </RegisterScreen>
    );
  }

  return (
    <RegisterScreen
      title="اطلاعات هویتی"
      lead="این اطلاعات باید دقیقاً با کارت ملی و شناسنامه شما یکی باشد. هر چیزی که وارد کنید تا پایان ثبت‌نام ذخیره می‌ماند."
      steps={birth.band === 'minor' ? STEPS_MINOR : STEPS_ADULT}
      current="identity"
      tier={tier}
      backHref="/courier/profile"
      footer={
        <Button size="lg" block loading={save.isPending} disabled={!ready} onClick={submit}>
          ادامه
        </Button>
      }
    >
      {profileQ.error && !profile ? (
        <StepNotice tone="info">اطلاعات قبلی شما بارگذاری نشد. همین‌جا وارد کنید؛ ذخیره می‌شود.</StepNotice>
      ) : null}
      {serverError ? <StepNotice>{serverError}</StepNotice> : null}

      <Field label="نام و نام خانوادگی" error={nameError || undefined} hint="مطابق کارت ملی">
        <Input
          value={name}
          autoComplete="name"
          onChange={(e) => setName(e.target.value)}
          onBlur={() => setTouched((t) => ({ ...t, name: true }))}
          maxLength={100}
        />
      </Field>

      <Field label="تاریخ تولد" error={birthError || undefined} hint="تقویم شمسی. با همین تاریخ سن شما بررسی می‌شود.">
        <JalaliDatePicker
          value={birthDate}
          invalid={Boolean(birthError)}
          onChange={(iso) => {
            setBirthDate(iso);
            setTouched((t) => ({ ...t, birth: true }));
          }}
        />
      </Field>
      {birth.band === 'blocked' ? (
        <StepNotice>ثبت‌نام برای افراد زیر ۱۵ سال امکان‌پذیر نیست.</StepNotice>
      ) : birth.band === 'too_old' ? (
        <StepNotice>تاریخ تولد معتبر نیست. تاریخ را دوباره بررسی کنید.</StepNotice>
      ) : birth.band === 'minor' ? (
        <StepNotice tone="info">
          سن شما {persianDigits(birth.years)} سال است. برای ۱۵ تا ۱۷ سال، تأیید یک ولی یا سرپرست لازم است. این گام در ادامه می‌آید.
        </StepNotice>
      ) : null}

      <div className={styles.group}>
        <span className={styles.groupLabel} id="id-type-label">
          نوع شناسه
        </span>
        <Segmented
          label="نوع شناسه"
          value={idMode}
          onChange={(v) => {
            setIdMode(v);
            setTouched((t) => ({ ...t, id: false }));
          }}
          options={[
            { value: 'national', label: 'کد ملی ایرانی' },
            { value: 'foreign', label: 'کد اتباع' },
          ]}
        />
      </div>

      {idMode === 'national' ? (
        <Field label="کد ملی" error={idError || undefined} hint="۱۰ رقم روی کارت ملی">
          <Input
            value={persianDigits(nid)}
            inputMode="numeric"
            dir="ltr"
            autoComplete="off"
            onChange={(e) => setNationalId(latinDigits(e.target.value).replace(/\D/g, '').slice(0, 10))}
            onBlur={() => setTouched((t) => ({ ...t, id: true }))}
          />
        </Field>
      ) : (
        <Field label="کد اتباع" error={idError || undefined} hint="کد اتباع یا اقامت روی کارت اقامت">
          <Input
            value={foreignCode}
            dir="ltr"
            autoComplete="off"
            onChange={(e) => setForeignCode(e.target.value)}
            onBlur={() => setTouched((t) => ({ ...t, id: true }))}
            maxLength={32}
          />
        </Field>
      )}

      <fieldset className={styles.tiers}>
        <legend className={styles.groupLabel}>نوع فعالیت</legend>
        <div className={styles.tierGrid}>
          {TIER_CHOICES.map((t) => {
            const on = tier === t.tier;
            return (
              <label key={t.tier} className={cn(styles.tier, on && styles.tierOn)}>
                <input
                  type="radio"
                  name="tier"
                  value={t.tier}
                  checked={on}
                  onChange={() => setTier(t.tier)}
                  className="sr-only"
                />
                <VehicleIcon tier={t.tier} size={56} state={on ? 'selected' : 'idle'} />
                <span className={styles.tierName}>{t.label}</span>
                <small className={styles.tierHint}>{t.hint}</small>
              </label>
            );
          })}
        </div>
        <WhyNote>نوع فعالیت مشخص می‌کند کدام سفارش‌ها به شما پیشنهاد شود. بعداً می‌توانید وسیله‌های دیگری هم اضافه کنید.</WhyNote>
      </fieldset>
    </RegisterScreen>
  );
}
