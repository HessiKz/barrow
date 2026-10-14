'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AppHeader } from '@/components/snapp/AppHeader';
import { useRouter } from '@/lib/motion/navigation';

export default function CourierNewTicket() {
  const router = useRouter();
  const [subject, setSubject] = useState('');
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const create = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject, title, message: desc }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'ارسال نشد');
      return json as { id: string };
    },
    onSuccess: (d) => router.push(`/courier/support/${d.id}`),
  });

  return (
    <>
      <AppHeader title="تیکت جدید" brand={false} backHref="/courier/support" />
      <div className="bx-page">
        <div className="bx-panel">
          <label className="bx-row-sub" style={{ display: 'block', marginBottom: 8 }}>موضوع</label>
          <select className="bx-auth-input" value={subject} onChange={(e) => setSubject(e.target.value)}>
            <option value="">انتخاب موضوع…</option>
            <option value="order">سفارش</option>
            <option value="payment">پرداخت و تسویه</option>
            <option value="other">سایر</option>
          </select>
          <label className="bx-row-sub" style={{ display: 'block', margin: '14px 0 8px' }}>عنوان</label>
          <input className="bx-auth-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="خلاصه مشکل" />
          <label className="bx-row-sub" style={{ display: 'block', margin: '14px 0 8px' }}>شرح</label>
          <textarea className="bx-auth-input" rows={5} value={desc} onChange={(e) => setDesc(e.target.value)} style={{ resize: 'vertical' }} />
          {create.isError ? <p className="bx-row-sub" style={{ color: 'var(--danger)', marginTop: 10 }}>{(create.error as Error).message}</p> : null}
          <button
            type="button"
            className="bx-btn"
            style={{ width: '100%', marginTop: 16 }}
            disabled={create.isPending || !subject || !title.trim() || !desc.trim()}
            onClick={() => create.mutate()}
          >
            {create.isPending ? 'در حال ارسال…' : 'ارسال تیکت'}
          </button>
        </div>
      </div>
    </>
  );
}
