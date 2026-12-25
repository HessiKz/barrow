'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toPersianDigits } from '@barrow/types';
import { useRouter } from '@/lib/motion/navigation';
import { ReferralCard } from '@/components/account/ReferralCard';
import { PageHeader } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Surface } from '@/components/ui/surface';
import { StickyAction } from '@/components/ui/sticky-action';
import { SkyField } from '@/components/ui/sky-field';
import { VehicleIcon } from '@/components/ui/vehicle-icon';
import { toast } from '@/components/ui/toast';
import { apiFetch, errorMessage, isApiError } from '@/lib/http/api';
import { refreshAuthQueries } from '@/lib/auth/session-sync';
import styles from './register.module.css';

type Terms = { id: string; version: string; content: string; publishedAt?: string | null };

export default function RegisterPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // 404 means nothing is published yet: then there is nothing to accept.
  const terms = useQuery({
    queryKey: ['terms', 'customer'],
    queryFn: () => apiFetch<Terms>('/api/terms?role=customer'),
    retry: false,
  });
  const termsPublished = Boolean(terms.data?.id);
  const noTerms = isApiError(terms.error) && terms.error.status === 404;
  const termsUnknown = terms.isError && !noTerms;
  const trimmed = name.trim();
  const ready = trimmed.length >= 2 && !termsUnknown && !terms.isPending && (accepted || !termsPublished) && !busy;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError('');
    try {
      await apiFetch('/api/auth/profile', { method: 'PUT', json: { fullName: trimmed } });
      if (termsPublished && terms.data) {
        await apiFetch('/api/terms/accept', { json: { versionId: terms.data.id } });
      }
      await refreshAuthQueries(qc);
      toast.success('ثبت‌نام انجام شد');
      router.replace('/dashboard');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <SkyField
        height={170}
        barTitle="ثبت‌نام"
        title="خوش آمدید"
        titleSize={28}
        lead="برای ارسال بار، نام خود را وارد کنید."
        scene={<VehicleIcon tier="hand_cart" tone="sky" size={72} />}
        sceneAlign="left"
      />
      <div className={styles.body}>
        <form id="register-form" className={styles.form} onSubmit={submit} noValidate>
          <Field label="نام و نام خانوادگی" hint="حداقل ۲ حرف">
            <Input
              autoComplete="name"
              autoFocus
              placeholder="مثلاً علی رضایی"
              value={name}
              maxLength={100}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>

          {terms.isPending ? <p className={styles.note}>در حال بارگذاری قوانین…</p> : null}
          {termsPublished && terms.data ? (
            <div className={styles.terms}>
              <p className={styles.termsTitle}>قوانین و شرایط بارو</p>
              <p className={styles.help}>
                نسخهٔ {toPersianDigits(terms.data.version)}. در اختلاف وزن، تأیید قیمت جدید با شماست.
              </p>
              <label className={styles.check}>
                <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
                <span>
                  <Link href="/customer/terms" className={styles.link} data-no-transition="true">
                    قوانین
                  </Link>{' '}
                  بارو را خوانده‌ام و می‌پذیرم.
                </span>
              </label>
            </div>
          ) : termsUnknown ? (
            <div className={styles.terms}>
              <p className={styles.note}>قوانین بارگذاری نشد. برای ثبت‌نام باید قوانین را ببینید.</p>
              <Button variant="ghost" size="sm" onClick={() => void terms.refetch()}>تلاش دوباره</Button>
            </div>
          ) : noTerms ? (
            <p className={styles.note}>قوانین بارو هنوز منتشر نشده است. بدون پذیرش قوانین ادامه می‌دهید.</p>
          ) : null}

          <Surface padded>
            <ReferralCard entryOnly />
          </Surface>

          {error ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}
        </form>
      </div>

      <StickyAction>
        <Button type="submit" form="register-form" size="lg" block loading={busy} disabled={!ready}>
          تأیید و ورود به خانه
        </Button>
      </StickyAction>
    </>
  );
}
