'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { toPersianDigits } from '@barrow/types';
import { formatToman } from '@/lib/admin/format';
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
  const { data, isLoading, isError } = useQuery<{ items: Row[] }>({
    queryKey: ['admin-disputes'],
    queryFn: async () => {
      const res = await fetch('/api/admin/disputes');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'خطا');
      return json;
    },
  });
  const items = data?.items ?? [];

  return (
    <AdminPage num="۵" title="اختلاف وزن" desc="پایش اختلاف وزن. تصمیم با فرستنده و سفیر است؛ ادمین رأی نمی‌دهد.">
      <div className="card">
        <div className="card-title">وضعیت اختلاف‌ها</div>
        {isError ? <AdminError text="دریافت اختلاف‌ها ناموفق بود." /> : null}
        {isLoading ? <AdminEmpty text="در حال بارگذاری…" /> : items.length === 0 ? <AdminEmpty text="اختلاف وزنی ثبت نشده." /> : (
          <table className="table">
            <thead><tr><th>سفارش</th><th>مشتری</th><th>وزن اعلامی</th><th>وزن واقعی</th><th>قیمت اولیه</th><th>قیمت جدید</th><th>وضعیت</th></tr></thead>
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
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </AdminPage>
  );
}
