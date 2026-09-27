'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatJalaliPretty, toPersianDigits } from '@barrow/types';
import { AdminEmpty, AdminError, AdminPage } from '@/components/admin/AdminPage';
import { TIER_FA } from '@/lib/admin/labels';

type Rule = { id: string; tier: string; commissionType: string; commissionValue: number; effectiveDate: string; isActive: boolean };

export default function Commissions() {
  const qc = useQueryClient();
  const [tier, setTier] = useState('four_wheel');
  const [value, setValue] = useState(15);
  const [kind, setKind] = useState('percentage');
  const { data, isLoading, isError } = useQuery<{ items: Rule[] }>({
    queryKey: ['admin-commissions'],
    queryFn: async () => {
      const res = await fetch('/api/admin/commissions');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'خطا');
      return json;
    },
  });
  const save = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/admin/commissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tier, commissionType: kind, commissionValue: value }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'ذخیره نشد');
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-commissions'] }),
  });
  const items = data?.items ?? [];

  return (
    <AdminPage num="۱۱" title="پورسانت" desc="کارمزد فعال پلتفرم — ذخیره، قانون جدید می‌سازد">
      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-title">قانون جدید</div>
        <div className="filter-bar">
          <select className="select" value={tier} onChange={(e) => setTier(e.target.value)}>
            {Object.entries(TIER_FA).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <select className="select" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="percentage">درصدی</option>
            <option value="flat">مبلغ ثابت</option>
          </select>
          <input className="input" type="number" style={{ maxWidth: 140 }} value={value} onChange={(e) => setValue(Number(e.target.value))} />
          <button type="button" className="btn btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>ذخیره</button>
        </div>
        {save.isError ? <p style={{ color: 'var(--danger)' }}>{(save.error as Error).message}</p> : null}
      </div>
      <div className="card">
        <div className="card-title">کارمزد جاری</div>
        {isError ? <AdminError text="دریافت پورسانت ناموفق بود." /> : null}
        {isLoading ? <AdminEmpty text="در حال بارگذاری…" /> : items.length === 0 ? <AdminEmpty text="قانونی تعریف نشده." /> : (
          <table className="table">
            <thead><tr><th>نوع پیک</th><th>نوع کارمزد</th><th>مقدار</th><th>تاریخ اعمال</th><th>وضعیت</th></tr></thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id}>
                  <td>{TIER_FA[r.tier] || r.tier}</td>
                  <td>{r.commissionType === 'flat' ? 'مبلغ ثابت' : 'درصدی'}</td>
                  <td>{r.commissionType === 'flat' ? toPersianDigits(r.commissionValue.toLocaleString('fa-IR')) : `${toPersianDigits(r.commissionValue)}٪`}</td>
                  <td>{formatJalaliPretty(r.effectiveDate)}</td>
                  <td><span className="badge success">{r.isActive ? 'فعال' : 'آرشیو'}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </AdminPage>
  );
}
