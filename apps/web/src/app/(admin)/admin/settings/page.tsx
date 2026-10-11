'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AdminEmpty, AdminError, AdminPage } from '@/components/admin/AdminPage';

const FIELDS: { key: string; label: string; kind: 'text' | 'bool' }[] = [
  { key: 'max_order_distance_km', label: 'حداکثر فاصله سفارش (کیلومتر)', kind: 'text' },
  { key: 'max_courier_wait_min', label: 'حداکثر زمان انتظار پیک (دقیقه)', kind: 'text' },
  { key: 'max_kyc_retries', label: 'حداکثر تلاش مجدد احراز هویت', kind: 'text' },
  { key: 'default_commission_pct', label: 'درصد کارمزد پیش‌فرض', kind: 'text' },
  { key: 'maintenance_mode', label: 'حالت تعمیر (سفارش جدید ثبت نمی‌شود)', kind: 'bool' },
  { key: 'referral_enabled', label: 'فعال بودن کد معرف', kind: 'bool' },
  { key: 'referral_customer_referrer_toman', label: 'پاداش معرف فرستنده (تومان)', kind: 'text' },
  { key: 'referral_customer_invitee_toman', label: 'هدیه فرستندهٔ دعوت‌شده (تومان)', kind: 'text' },
  { key: 'referral_courier_referrer_toman', label: 'پاداش معرف سفیر (تومان)', kind: 'text' },
  { key: 'referral_courier_invitee_toman', label: 'هدیه سفیر دعوت‌شده (تومان)', kind: 'text' },
];

export default function Settings() {
  const qc = useQueryClient();
  const { data, isLoading, isError } = useQuery<Record<string, string>>({
    queryKey: ['admin-settings'],
    queryFn: async () => {
      const res = await fetch('/api/admin/settings');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'خطا');
      return json;
    },
  });
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<string | null>(null);
  useEffect(() => {
    if (data) setDraft(data);
  }, [data]);

  const save = useMutation({
    mutationFn: async (patch: Record<string, string>) => {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'ذخیره نشد');
    },
    onSuccess: () => {
      setEditing(null);
      void qc.invalidateQueries({ queryKey: ['admin-settings'] });
    },
  });

  return (
    <AdminPage num="۱۹" title="تنظیمات سیستم" desc="مقادیر ذخیره‌شده در سرور">
      <div className="card">
        <div className="card-title">تنظیمات عمومی</div>
        {isError ? <AdminError text="دریافت تنظیمات ناموفق بود." /> : null}
        {isLoading ? <AdminEmpty text="در حال بارگذاری…" /> : FIELDS.map((f, i) => (
          <div key={f.key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 0', borderBottom: i < FIELDS.length - 1 ? '1px solid var(--cream-200)' : 'none', gap: 12 }}>
            <span style={{ fontSize: '.85rem', fontWeight: 600, color: 'var(--ink-900)' }}>{f.label}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {editing === f.key ? (
                f.kind === 'bool' ? (
                  <select className="select" value={draft[f.key] ?? 'false'} onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}>
                    <option value="false">خیر</option>
                    <option value="true">بله</option>
                  </select>
                ) : (
                  <input className="input" style={{ maxWidth: 120 }} value={draft[f.key] ?? ''} onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))} />
                )
              ) : (
                <span style={{ fontSize: '.85rem', color: 'var(--ink-500)', fontWeight: 600 }}>
                  {f.kind === 'bool' ? (draft[f.key] === 'true' ? 'بله' : 'خیر') : (draft[f.key] ?? '—')}
                </span>
              )}
              {editing === f.key ? (
                <button type="button" className="btn btn-sm btn-primary" disabled={save.isPending} onClick={() => save.mutate({ [f.key]: draft[f.key] })}>ذخیره</button>
              ) : (
                <button type="button" className="btn btn-sm btn-outline" onClick={() => setEditing(f.key)}>ویرایش</button>
              )}
            </div>
          </div>
        ))}
        {save.isError ? <p style={{ color: 'var(--danger)' }}>{(save.error as Error).message}</p> : null}
      </div>
    </AdminPage>
  );
}
