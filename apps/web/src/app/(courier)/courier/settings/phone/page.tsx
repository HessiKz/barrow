'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch, errorMessage } from '@/lib/http/api';
import { PageHeader } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import { Field, Textarea } from '@/components/ui/field';
import { PhoneInput, normalizePhone } from '@/components/ui/PhoneInput';
import { StatusBadge } from '@/components/ui/status-badge';
import { DateText } from '@/components/ui/date-text';
import { ErrorState } from '@/components/ui/states';
import { SkeletonList } from '@/components/ui/skeleton';
import { Surface, ListRow } from '@/components/ui/surface';
import { StepNotice, WhyNote } from '@/components/courier/CourierRegisterShell';
import { useMe } from '@/lib/auth/me';
import { persianDigits } from '@/lib/courier/jalali';
import styles from './phone.module.css';

type Ticket = { id: string; subject: string; status: string; createdAt: string };

const PHONE_SUBJECT = 'تغییر شماره موبایل';

export default function CourierPhoneChange() {
  const me = useMe();
  const qc = useQueryClient();
  const ticketsQ = useQuery({
    queryKey: ['tickets'],
    queryFn: () => apiFetch<Ticket[]>('/api/tickets'),
  });
  const [newPhone, setNewPhone] = useState('');
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState('');

  const requests = (ticketsQ.data ?? []).filter((t) => t.subject === PHONE_SUBJECT);
  const latest = requests[0];
  const openRequest = requests.find((t) => t.status !== 'closed');
  const current = me.data?.phone ?? '';

  const phoneError =
    touched && !/^09\d{9}$/.test(newPhone)
      ? 'شماره را با ۰۹ و ۱۱ رقم وارد کنید'
      : touched && newPhone === current
        ? 'این همان شماره فعلی شماست'
        : '';

  const send = useMutation({
    mutationFn: () =>
      apiFetch<{ id: string }>('/api/tickets', {
        json: {
          kind: 'phone_change',
          subject: PHONE_SUBJECT,
          newPhone,
          message: note.trim() || undefined,
        },
      }),
    onSuccess: async () => {
      setServerError('');
      setNewPhone('');
      setNote('');
      setTouched(false);
      await qc.invalidateQueries({ queryKey: ['tickets'] });
    },
    onError: (e) => setServerError(errorMessage(e)),
  });

  const submit = () => {
    setTouched(true);
    setServerError('');
    if (!/^09\d{9}$/.test(newPhone) || newPhone === current || openRequest || send.isPending) return;
    send.mutate();
  };

  return (
    <>
      <PageHeader title="تغییر شماره موبایل" backHref="/courier/settings" />
      <div className={styles.body}>
        <WhyNote>
          تغییر شماره از طریق پشتیبانی انجام می‌شود تا حساب شما امن بماند. درخواست را ثبت کنید؛ پشتیبانی آن را بررسی می‌کند و وضعیت را همین‌جا می‌بینید.
        </WhyNote>

        <Surface title="وضعیت درخواست" className={styles.surface}>
          {ticketsQ.isPending ? (
            <SkeletonList rows={1} />
          ) : ticketsQ.error ? (
            <ErrorState error={ticketsQ.error} onRetry={() => void ticketsQ.refetch()} />
          ) : latest ? (
            <ListRow
              href={`/courier/support/${latest.id}`}
              title="درخواست تغییر شماره"
              subtitle={<>ثبت شده در <DateText value={latest.createdAt} mode="date" /></>}
              trailing={<StatusBadge kind="ticket" status={latest.status} />}
            />
          ) : (
            <ListRow title="درخواستی ثبت نشده است" subtitle="هنوز درخواست تغییر شماره ندارید" />
          )}
        </Surface>

        {openRequest ? (
          <StepNotice tone="info">
            یک درخواست تغییر شماره در انتظار پاسخ دارید. تا پایان آن، درخواست تازه ثبت نمی‌شود.{' '}
            <Link href={`/courier/support/${openRequest.id}`} className={styles.inline}>
              دیدن درخواست
            </Link>
          </StepNotice>
        ) : ticketsQ.isPending ? null : (
          // Not before the requests are known: an open one must hide the form.
          <form
            className={styles.form}
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <Field label="شماره جدید" error={phoneError || undefined} hint={current ? `شماره فعلی: ${persianDigits(current)}` : undefined}>
              <PhoneInput value={newPhone} onChange={(v) => setNewPhone(normalizePhone(v))} />
            </Field>
            <Field label="توضیح" optional hint="اگر نکته‌ای برای بررسی دارید بنویسید">
              <Textarea rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            {serverError ? <StepNotice>{serverError}</StepNotice> : null}
            <Button type="submit" size="lg" block loading={send.isPending} disabled={send.isPending}>
              ثبت درخواست تغییر شماره
            </Button>
          </form>
        )}
      </div>
    </>
  );
}
