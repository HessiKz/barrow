'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatJalaliPretty } from '@barrow/types';
import { AdminEmpty, AdminError, AdminPage } from '@/components/admin/AdminPage';
import { ROLE_FA } from '@/lib/admin/labels';

type Row = { id: string; role: string; version: string; content: string; isPublished: boolean; createdAt: string };

export default function Terms() {
  const qc = useQueryClient();
  const [role, setRole] = useState('customer');
  const [version, setVersion] = useState('');
  const [content, setContent] = useState('');
  const { data, isLoading, isError } = useQuery<{ items: Row[] }>({
    queryKey: ['admin-terms'],
    queryFn: async () => {
      const res = await fetch('/api/admin/terms');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'خطا');
      return json;
    },
  });
  const publish = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/admin/terms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role, version, content }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'منتشر نشد');
    },
    onSuccess: () => {
      setVersion('');
      setContent('');
      void qc.invalidateQueries({ queryKey: ['admin-terms'] });
    },
  });

  return (
    <AdminPage num="۱۷" title="قوانین" desc="نسخه‌های منتشرشده برای فرستنده و سفیر">
      <div className="card">
        <div className="card-title">انتشار نسخه جدید</div>
        <div className="form-grid">
          <div className="label">گروه کاربری</div>
          <select className="input" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="customer">فرستندگان</option>
            <option value="courier">سفیران</option>
          </select>
          <div className="label">نسخه</div>
          <input className="input" placeholder="مثال: ۲.۰" value={version} onChange={(e) => setVersion(e.target.value)} />
          <div className="label">متن قوانین</div>
          <textarea className="input" placeholder="متن کامل قوانین..." style={{ minHeight: 200 }} value={content} onChange={(e) => setContent(e.target.value)} />
          <div style={{ marginTop: 12 }}>
            <button type="button" className="btn btn-primary" disabled={publish.isPending || !version.trim() || !content.trim()} onClick={() => publish.mutate()}>
              {publish.isPending ? 'در حال انتشار…' : 'انتشار نسخه جدید'}
            </button>
          </div>
          {publish.isError ? <p style={{ color: 'var(--danger)' }}>{(publish.error as Error).message}</p> : null}
        </div>
      </div>
      <div className="card" style={{ marginTop: 20 }}>
        <div className="card-title">نسخه‌های قبلی</div>
        {isError ? <AdminError text="دریافت قوانین ناموفق بود." /> : null}
        {isLoading ? <AdminEmpty text="در حال بارگذاری…" /> : (data?.items ?? []).length === 0 ? <AdminEmpty text="نسخه‌ای منتشر نشده." /> : (
          <table className="table">
            <thead><tr><th>نسخه</th><th>گروه</th><th>تاریخ</th><th>وضعیت</th></tr></thead>
            <tbody>
              {(data?.items ?? []).map((t) => (
                <tr key={t.id}>
                  <td>{t.version}</td>
                  <td>{ROLE_FA[t.role] || t.role}</td>
                  <td>{formatJalaliPretty(t.createdAt)}</td>
                  <td><span className={`badge ${t.isPublished ? 'success' : 'muted'}`}>{t.isPublished ? 'منتشر شده' : 'آرشیو'}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </AdminPage>
  );
}
