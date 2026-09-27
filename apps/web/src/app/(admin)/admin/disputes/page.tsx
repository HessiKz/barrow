'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatToman, toPersianDigits } from '@barrow/types';
import { AdminEmpty, AdminError, AdminPage } from '@/components/admin/AdminPage';
import { DISPUTE_FA, badgeClass } from '@/lib/admin/labels';

type Row = {
  id: string;
  orderNumber: string;
  customerName: string;
  originalWeightKg: number;
  flaggedWeightKg: number;
  originalPrice: number;
  revisedPrice: number;
  decision: string;
};

export default function Disputes() {
  const qc = useQueryClient();
  const { data, isLoading, isError } = useQuery<{ items: Row[] }>({
    queryKey: ['admin-disputes'],
    queryFn: async () => {
      const res = await fetch('/api/admin/disputes');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'خطا');
      return json;
    },
  });
  const decide = useMutation({
    mutationFn: async ({ id, decision }: { id: string; decision: 'accepted' | 'rejected' }) => {
      const res = await fetch(`/api/admin/disputes/${id}/decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'ثبت نشد');
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-disputes'] }),
  });
  const items = data?.items ?? [];

  return (
    <AdminPage num="۵" title="اختلاف وزن" desc="درخواست‌های واقعی اختلاف وزن">
      <div className="card">
        <div className="card-title">صف بررسی</div>
        {isError ? <AdminError text="دریافت اختلاف‌ها ناموفق بود." /> : null}
        {isLoading ? <AdminEmpty text="در حال بارگذاری…" /> : items.length === 0 ? <AdminEmpty text="اختلاف وزنی ثبت نشده." /> : (
          <table className="table">
            <thead><tr><th>سفارش</th><th>مشتری</th><th>وزن اعلامی</th><th>وزن واقعی</th><th>قیمت اولیه</th><th>قیمت جدید</th><th>وضعیت</th><th>عملیات</th></tr></thead>
            <tbody>
              {items.map((d) => (
                <tr key={d.id}>
                  <td className="num">{toPersianDigits(d.orderNumber)}</td>
                  <td>{d.customerName}</td>
                  <td>{toPersianDigits(d.originalWeightKg)} کg</td>
                  <td className="num">{toPersianDigits(d.flaggedWeightKg)} کg</td>
                  <td className="num">{formatToman(d.originalPrice)}</td>
                  <td className="num">{formatToman(d.revisedPrice)}</td>
                  <td><span className={`badge ${badgeClass(d.decision)}`}>{DISPUTE_FA[d.decision] || d.decision}</span></td>
                  <td>
                    {d.decision === 'pending' ? (
                      <div className="btn-row">
                        <button type="button" className="btn btn-sm btn-outline mustard" disabled={decide.isPending} onClick={() => decide.mutate({ id: d.id, decision: 'accepted' })}>تأیید</button>
                        <button type="button" className="btn btn-sm btn-outline danger" disabled={decide.isPending} onClick={() => decide.mutate({ id: d.id, decision: 'rejected' })}>رد</button>
                      </div>
                    ) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {decide.isError ? <p style={{ color: 'var(--danger)', fontSize: '.8rem' }}>{(decide.error as Error).message}</p> : null}
      </div>
    </AdminPage>
  );
}
