'use client';

import { useRouter } from '@/lib/motion/navigation';
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';

export default function NewTicketPage() {
  const router = useRouter();
  const [subject, setSubject] = useState('');
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');

  const create = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/tickets', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject, title, message: desc }),
      });
      return res.json();
    },
    onSuccess: (d: any) => router.push(`/customer/support/${d.id}`),
  });

  return (
    <>
      <div className="hdr"><button className="back" type="button" onClick={() => router.back()}>‹</button><span className="hdr-title">تیکت جدید</span></div>
      <div className="px-5 py-4">
        <div className="label first">موضوع</div>
        <select className="input" value={subject} onChange={e => setSubject(e.target.value)}>
          <option value="">انتخاب موضوع…</option>
          <option value="order">سفارش</option>
          <option value="courier">سفیر</option>
          <option value="payment">پرداخت</option>
          <option value="other">سایر</option>
        </select>
        <div className="label">عنوان</div>
        <input className="input" type="text" placeholder="مثال: سفارش من دیر تحویل داده شد" value={title} onChange={e => setTitle(e.target.value)} />
        <div className="label">شرح مسئله</div>
        <textarea className="input" placeholder="مشکل خود را شرح دهید" style={{ minHeight: 120 }} value={desc} onChange={e => setDesc(e.target.value)} />
        <div className="label">پیوست</div>
        <div className="upload-area">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1677bb" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ marginBottom: 4 }}><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>
          <div>افزودن تصویر یا فایل</div>
        </div>
        <button className="btn-primary" style={{ marginTop: 18 }} onClick={() => create.mutate()} disabled={!subject || !title || !desc}>ارسال تیکت ←</button>
      </div>
      <style>{`
        .hdr { display: flex; align-items: center; padding: 8px 20px 12px; border-bottom: 1px solid var(--cream-200); gap: 8px; }
        .back { font-size: 1.8rem; font-weight: 600; color: var(--accent-600); cursor: pointer; line-height: 1; }
        .hdr-title { font-size: 1rem; font-weight: 800; color: var(--ink-900); flex: 1; }
        .label { font-size: 0.72rem; font-weight: 700; color: var(--ink-500); letter-spacing: 0.08em; margin: 16px 0 10px; }
        .label.first { margin-top: 0; }
        .input { width: 100%; padding: 14px 16px; background: var(--cream-100); border: 1px solid var(--cream-300); border-radius: 8px; font-family: 'Vazirmatn', sans-serif; font-size: 0.95rem; font-weight: 500; color: var(--ink-900); outline: none; }
        textarea.input { min-height: 90px; resize: vertical; line-height: 1.5; }
        .upload-area { border: 2px dashed var(--accent-600); background: color-mix(in srgb, var(--accent-600) 4%, transparent); border-radius: 8px; padding: 24px 16px; text-align: center; color: var(--ink-500); font-size: 0.82rem; cursor: pointer; }
        .btn-primary { width: 100%; padding: 16px; background: var(--accent-600); color: var(--cream-50); font-size: 0.95rem; font-weight: 700; border: none; border-radius: 8px; cursor: pointer; font-family: 'Vazirmatn', sans-serif; }
        .btn-primary:disabled { background: var(--cream-300); color: var(--ink-500); cursor: not-allowed; }
      `}</style>
    </>
  );
}
