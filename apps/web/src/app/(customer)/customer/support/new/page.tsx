'use client';

import { useRouter } from '@/lib/motion/navigation';
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AppHeader } from '@/components/snapp/AppHeader';
import { fromPersianDigits } from '@barrow/types';

export default function NewTicketPage() {
  const router = useRouter();
  const [subject, setSubject] = useState('');
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [newPhone, setNewPhone] = useState('');

  const create = useMutation({
    mutationFn: async () => {
      const body: Record<string, string> = { subject, title, message: desc };
      if (subject === 'phone_change') {
        body.kind = 'phone_change';
        body.newPhone = fromPersianDigits(newPhone);
      }
      const res = await fetch('/api/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'ارسال نشد');
      return json as { id: string };
    },
    onSuccess: (d) => router.push(`/customer/support/${d.id}`),
  });

  const ready = subject === 'phone_change'
    ? fromPersianDigits(newPhone).replace(/\D/g, '').length === 11
    : Boolean(subject && title.trim() && desc.trim());

  return (
    <>
      <AppHeader title="تیکت جدید" brand={false} backHref="/customer/support" />
      <div className="bx-page">
        <div className="bx-panel">
          <label className="bx-row-sub" style={{ display: 'block', marginBottom: 8 }}>موضوع</label>
          <select className="bx-auth-input" value={subject} onChange={(e) => setSubject(e.target.value)}>
            <option value="">انتخاب موضوع…</option>
            <option value="order">سفارش</option>
            <option value="courier">سفیر</option>
            <option value="payment">پرداخت</option>
            <option value="phone_change">تغییر شماره موبایل</option>
            <option value="other">سایر</option>
          </select>
          {subject === 'phone_change' ? (
            <>
              <label className="bx-row-sub" style={{ display: 'block', margin: '14px 0 8px' }}>شماره جدید</label>
              <input className="bx-auth-input" dir="ltr" inputMode="numeric" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} placeholder="۰۹۱۲۳۴۵۶۷۸۹" />
              <label className="bx-row-sub" style={{ display: 'block', margin: '14px 0 8px' }}>توضیح (اختیاری)</label>
              <textarea className="bx-auth-input" rows={4} value={desc} onChange={(e) => setDesc(e.target.value)} style={{ resize: 'vertical' }} />
            </>
          ) : (
            <>
              <label className="bx-row-sub" style={{ display: 'block', margin: '14px 0 8px' }}>عنوان</label>
              <input className="bx-auth-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: سفارش من دیر تحویل داده شد" />
              <label className="bx-row-sub" style={{ display: 'block', margin: '14px 0 8px' }}>شرح مسئله</label>
              <textarea className="bx-auth-input" rows={5} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="مشکل خود را شرح دهید" style={{ resize: 'vertical' }} />
            </>
          )}
          {create.isError ? <p className="bx-row-sub" style={{ color: 'var(--danger)', marginTop: 10 }}>{(create.error as Error).message}</p> : null}
          <button type="button" className="bx-btn" style={{ width: '100%', marginTop: 16 }} onClick={() => create.mutate()} disabled={!ready || create.isPending}>
            {create.isPending ? 'در حال ارسال…' : 'ارسال تیکت'}
          </button>
        </div>
      </div>
    </>
  );
}
