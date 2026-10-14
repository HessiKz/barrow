'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { fromPersianDigits, toPersianDigits } from '@barrow/types';

function normalizeMobile(raw: string) {
  let d = fromPersianDigits(raw).replace(/\D/g, '');
  if (d.startsWith('98') && d.length === 12) d = '0' + d.slice(2);
  if (d.startsWith('9') && d.length === 10) d = '0' + d;
  return d;
}

export function PhoneChangeForm({ onDone }: { onDone: (ticketId: string) => void }) {
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const next = normalizeMobile(phone);
  const create = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'phone_change',
          newPhone: next,
          message: note.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'ثبت تیکت ناموفق بود');
      return json as { id: string };
    },
    onSuccess: (d) => onDone(d.id),
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (next.length === 11) create.mutate();
      }}
    >
      <p style={{ fontSize: '.85rem', color: 'var(--ink-500)', lineHeight: 1.7, marginBottom: 16 }}>
        شماره جدید را وارد کنید. پشتیبانی بعد از بررسی، شماره را در حساب شما عوض می‌کند. تا تأیید تیکت، با همان شماره فعلی وارد می‌شوید.
      </p>
      <label className="bx-row-sub" style={{ display: 'block', marginBottom: 8 }}>شماره موبایل جدید</label>
      <input
        className="bx-auth-input"
        inputMode="numeric"
        autoComplete="tel"
        dir="ltr"
        placeholder="۰۹۱۲۳۴۵۶۷۸۹"
        value={toPersianDigits(phone)}
        onChange={(e) => setPhone(fromPersianDigits(e.target.value).replace(/\D/g, '').slice(0, 11))}
      />
      <label className="bx-row-sub" style={{ display: 'block', margin: '14px 0 8px' }}>توضیح (اختیاری)</label>
      <textarea
        className="bx-auth-input"
        rows={3}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="مثلاً سیم‌کارت گم شده"
        style={{ resize: 'vertical' }}
      />
      {create.isError ? (
        <p className="bx-row-sub" style={{ color: 'var(--danger)', marginTop: 10 }}>{(create.error as Error).message}</p>
      ) : null}
      <button type="submit" className="bx-btn" style={{ width: '100%', marginTop: 16 }} disabled={create.isPending || next.length !== 11}>
        {create.isPending ? 'در حال ارسال…' : 'ثبت تیکت تغییر شماره'}
      </button>
    </form>
  );
}
