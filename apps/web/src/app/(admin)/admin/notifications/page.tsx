'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatJalaliPretty } from '@barrow/types';
import { AdminEmpty, AdminError, AdminPage } from '@/components/admin/AdminPage';
import { AUDIENCE_FA, CATEGORY_FA } from '@/lib/admin/labels';

type Row = { id: string; title: string; category: string; targetAudience: string; sentAt: string };

export default function Notifications() {
  const qc = useQueryClient();
  const [category, setCategory] = useState('operational');
  const [audience, setAudience] = useState('all');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const { data, isLoading, isError } = useQuery<{ items: Row[] }>({
    queryKey: ['admin-notifications'],
    queryFn: async () => {
      const res = await fetch('/api/admin/notifications');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'خطا');
      return json;
    },
  });
  const send = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/admin/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category, audience, title, message }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'ارسال نشد');
    },
    onSuccess: () => {
      setTitle('');
      setMessage('');
      void qc.invalidateQueries({ queryKey: ['admin-notifications'] });
    },
  });

  return (
    <AdminPage num="۱۶" title="اعلان‌ها" desc="ارسال اعلان واقعی به صندوق کاربران">
      <div className="card">
        <div className="card-title">ارسال اعلان جدید</div>
        <div className="form-grid">
          <div className="label">دسته‌بندی</div>
          <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="operational">عملیاتی</option>
            <option value="promotional">تبلیغاتی</option>
          </select>
          <div className="label">مخاطب</div>
          <select className="input" value={audience} onChange={(e) => setAudience(e.target.value)}>
            <option value="all">همه</option>
            <option value="customers">فرستندگان</option>
            <option value="couriers">سفیران</option>
          </select>
          <div className="label">عنوان</div>
          <input className="input" placeholder="عنوان اعلان..." value={title} onChange={(e) => setTitle(e.target.value)} />
          <div className="label">متن</div>
          <textarea className="input" placeholder="متن اعلان..." style={{ minHeight: 100 }} value={message} onChange={(e) => setMessage(e.target.value)} />
          <div style={{ marginTop: 12 }}>
            <button type="button" className="btn btn-primary" disabled={send.isPending || !title.trim() || !message.trim()} onClick={() => send.mutate()}>
              {send.isPending ? 'در حال ارسال…' : 'ارسال اعلان'}
            </button>
          </div>
          {send.isError ? <p style={{ color: 'var(--danger)' }}>{(send.error as Error).message}</p> : null}
        </div>
      </div>
      <div className="card" style={{ marginTop: 20 }}>
        <div className="card-title">اعلان‌های اخیر</div>
        {isError ? <AdminError text="دریافت اعلان‌ها ناموفق بود." /> : null}
        {isLoading ? <AdminEmpty text="در حال بارگذاری…" /> : (data?.items ?? []).length === 0 ? <AdminEmpty text="اعلانی ارسال نشده." /> : (
          <table className="table">
            <thead><tr><th>عنوان</th><th>دسته</th><th>مخاطب</th><th>تاریخ</th></tr></thead>
            <tbody>
              {(data?.items ?? []).map((n) => (
                <tr key={n.id}>
                  <td>{n.title}</td>
                  <td><span className="badge light">{CATEGORY_FA[n.category] || n.category}</span></td>
                  <td>{AUDIENCE_FA[n.targetAudience] || n.targetAudience}</td>
                  <td>{formatJalaliPretty(n.sentAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </AdminPage>
  );
}
