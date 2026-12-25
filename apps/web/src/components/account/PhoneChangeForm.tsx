'use client';

import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { fromPersianDigits, toPersianDigits } from '@barrow/types';
import { apiFetch, errorMessage } from '@/lib/http/api';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import styles from './account.module.css';

function normalizeMobile(raw: string) {
  let d = fromPersianDigits(raw).replace(/\D/g, '');
  if (d.startsWith('98') && d.length === 12) d = '0' + d.slice(2);
  if (d.startsWith('9') && d.length === 10) d = '0' + d;
  return d;
}

/** Opens a phone_change ticket. Support changes the number after review. */
export function PhoneChangeForm({ onDone, currentPhone }: { onDone: (ticketId: string) => void; currentPhone?: string }) {
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const next = normalizeMobile(phone);
  const sameAsCurrent = Boolean(currentPhone) && next === currentPhone;
  const valid = next.length === 11 && /^09\d{9}$/.test(next) && !sameAsCurrent;

  const create = useMutation({
    mutationFn: () =>
      apiFetch<{ id: string }>('/api/tickets', {
        json: {
          kind: 'phone_change',
          newPhone: next,
          message: note.trim() || undefined,
        },
      }),
    onSuccess: (d) => onDone(d.id),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (valid && !create.isPending) create.mutate();
  };

  return (
    <form className={styles.stack} onSubmit={submit} noValidate>
      {currentPhone ? (
        <p className={styles.currentPhone}>
          شماره فعلی: <span dir="ltr">{toPersianDigits(currentPhone)}</span>
        </p>
      ) : null}
      <p className={styles.help}>
        شماره جدید را وارد کنید. پشتیبانی بعد از بررسی، شماره را در حساب شما عوض می‌کند. تا آن موقع با شماره فعلی وارد می‌شوید.
      </p>
      <Field
        label="شماره موبایل جدید"
        error={phone && sameAsCurrent ? 'این همان شماره فعلی شماست.' : phone && next.length === 11 && !valid ? 'شماره معتبر نیست.' : undefined}
      >
        <Input
          inputMode="numeric"
          autoComplete="tel"
          dir="ltr"
          placeholder="۰۹۱۲۳۴۵۶۷۸۹"
          value={toPersianDigits(phone)}
          onChange={(e) => setPhone(fromPersianDigits(e.target.value).replace(/\D/g, '').slice(0, 11))}
          className={styles.ltrInput}
        />
      </Field>
      <Field label="توضیح" optional>
        <Textarea
          rows={3}
          value={note}
          maxLength={2000}
          onChange={(e) => setNote(e.target.value)}
          placeholder="مثلاً سیم‌کارت گم شده است"
        />
      </Field>
      {create.isError ? (
        <p className={styles.formError} role="alert">
          {errorMessage(create.error)}
        </p>
      ) : null}
      <Button type="submit" size="lg" block loading={create.isPending} disabled={!valid}>
        ثبت درخواست تغییر شماره
      </Button>
    </form>
  );
}
