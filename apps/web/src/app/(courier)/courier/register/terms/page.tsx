'use client';

import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { COURIER_PROFILE_KEY, getCourierProfile } from '@/lib/courier/register-api';
import { useRouter } from '@/lib/motion/navigation';
import { apiFetch, errorMessage } from '@/lib/http/api';
import { Button } from '@/components/ui/button';
import { ErrorState, SkeletonText } from '@/components/ui';
import { RegisterScreen, StepNotice, WhyNote, type RegisterStepKey } from '@/components/courier/CourierRegisterShell';
import { clearCourierKycDraft, clearGuardianDraft, loadCourierKycDraft, loadGuardianDraft } from '@/lib/courier/kyc-draft';
import { submitFailure, type SubmitNext } from '@/lib/courier/kyc-rules';
import { persianDigits } from '@/lib/courier/jalali';
import { isApiError } from '@/lib/http/api';
import styles from './terms.module.css';

type Terms = { id: string; version?: string; content?: string };

const STEPS: RegisterStepKey[] = ['identity', 'documents', 'terms'];

const NEXT_PATH: Record<Exclude<SubmitNext, 'stay'>, string> = {
  identity: '/courier/register/kyc',
  guardian: '/courier/register/guardian',
  documents: '/courier/register/documents',
  terms: '/courier/register/terms',
  support: '/courier/support/new',
};

const NEXT_LABEL: Record<Exclude<SubmitNext, 'stay'>, string> = {
  identity: 'اصلاح اطلاعات هویتی',
  guardian: 'اصلاح تأیید سرپرست',
  documents: 'رفتن به مدارک',
  terms: 'بازخوانی قوانین',
  support: 'ثبت درخواست پشتیبانی',
};

export default function CourierTerms() {
  const router = useRouter();
  const qc = useQueryClient();
  const termsQ = useQuery({
    queryKey: ['terms', 'courier'],
    queryFn: async () => apiFetch<Terms>('/api/terms?role=courier'),
    retry: 1,
  });
  const [accept, setAccept] = useState(false);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<{ text: string; next: SubmitNext } | null>(null);
  const [draftOk, setDraftOk] = useState<boolean | null>(null);

  const profileQ = useQuery({ queryKey: COURIER_PROFILE_KEY, queryFn: getCourierProfile });
  const profile = profileQ.data;

  useEffect(() => {
    if (!profileQ.isSuccess) return;
    const draft = loadCourierKycDraft();
    const ok = Boolean((draft?.fullName || profile?.fullName) && (draft?.birthDate || profile?.birthDate));
    setDraftOk(ok);
    if (!ok) router.replace('/courier/register/kyc');
  }, [router, profileQ.isSuccess, profile]);

  const terms = termsQ.data;
  const canSubmit = Boolean(terms?.id) && accept && draftOk === true;

  async function run() {
    const draft = loadCourierKycDraft();
    const birthDate = draft?.birthDate || profile?.birthDate;
    const guardian = draft?.guardian ?? loadGuardianDraft(profile?.phone);
    if (!birthDate || !terms?.id || sending) return;
    setFailure(null);
    setSending(true);
    try {
      await apiFetch('/api/courier/kyc/submit', {
        json: {
          termsVersionId: terms.id,
          birthDate,
          guardian: guardian
            ? {
                guardianFullName: guardian.guardianFullName,
                guardianNationalId: guardian.guardianNationalId || null,
                guardianMobile: guardian.guardianMobile,
                letterUrl: guardian.letterUrl || null,
              }
            : undefined,
        },
      });
      clearCourierKycDraft();
      clearGuardianDraft(profile?.phone);
      await qc.invalidateQueries({ queryKey: COURIER_PROFILE_KEY });
      router.push('/courier/register/sent');
    } catch (e) {
      setSending(false);
      const code = isApiError(e) ? e.code : undefined;
      setFailure(submitFailure(code, errorMessage(e)));
    }
  }

  return (
    <RegisterScreen
      title="قوانین و شرایط سفیران"
      lead="پیش از ثبت نهایی، قوانین را بخوانید. با پذیرش آن، درخواست شما برای بررسی ارسال می‌شود."
      steps={STEPS}
      current="terms"
      backHref="/courier/register/documents"
      footer={
        <Button size="lg" block loading={sending} disabled={!canSubmit || sending} onClick={() => void run()}>
          ثبت نهایی درخواست
        </Button>
      }
    >
      {failure ? (
        <StepNotice>
          <span>{failure.text}</span>
          {failure.next !== 'stay' ? (
            <button type="button" className={styles.fixBtn} onClick={() => router.push(NEXT_PATH[failure.next as Exclude<SubmitNext, 'stay'>])}>
              {NEXT_LABEL[failure.next as Exclude<SubmitNext, 'stay'>]}
            </button>
          ) : null}
        </StepNotice>
      ) : null}

      {termsQ.isPending ? (
        <SkeletonText lines={6} />
      ) : termsQ.error || !terms?.id ? (
        <ErrorState
          error={termsQ.error}
          title="قوانین بارگذاری نشد"
          description={!terms?.id && !termsQ.error ? 'هنوز نسخهٔ منتشرشدهٔ قوانین سفیران وجود ندارد. بعداً دوباره امتحان کنید.' : undefined}
          onRetry={() => void termsQ.refetch()}
        />
      ) : (
        <>
          <div className={styles.meta}>
            {terms.version ? <span>نسخهٔ {persianDigits(terms.version)}</span> : null}
          </div>
          <div className={styles.doc} tabIndex={0} aria-label="متن قوانین">
            {(terms.content ?? '')
              .split(/\n\s*\n/)
              .map((block) => block.trim())
              .filter(Boolean)
              .map((block, i) => (
                <p key={i}>{block}</p>
              ))}
          </div>
          <label className={styles.accept}>
            <input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} />
            <span>قوانین و شرایط سفیران بارو را خوانده‌ام و می‌پذیرم.</span>
          </label>
          <WhyNote>پذیرش قوانین بخشی از ثبت‌نام است. بدون آن درخواست شما برای بررسی ارسال نمی‌شود.</WhyNote>
        </>
      )}
    </RegisterScreen>
  );
}

