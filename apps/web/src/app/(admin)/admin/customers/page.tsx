'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatJalaliPretty, toPersianDigits } from '@barrow/types';
import { formatToman } from '@/lib/admin/format';
import { AdminEmpty, AdminError, AdminPage } from '@/components/admin/AdminPage';

type Row = { id: string; fullName: string; phone: string; orderCount: number; spent: number; createdAt: string };

export default function Customers() {
  const [q, setQ] = useState('');
  const { data, isLoading, isError } = useQuery<{ items: Row[] }>({
    queryKey: ['admin-customers', q],
    queryFn: async () => {
      const res = await fetch(`/api/admin/customers?q=${encodeURIComponent(q)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'خطا');
      return json;
    },
  });
  const items = data?.items ?? [];

  return (
    <AdminPage num="۹" title="فرستندگان" desc="کاربرانی که سفارش ثبت کرده‌اند یا با نقش فرستنده وارد شده‌اند">
      <div className="filter-bar">
        <input className="input" placeholder="جستجوی نام یا موبایل..." style={{ maxWidth: 280 }} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {isError ? <AdminError text="دریافت فرستندگان ناموفق بود." /> : null}
      {isLoading ? <AdminEmpty text="در حال بارگذاری…" /> : items.length === 0 ? <AdminEmpty text="فرستنده‌ای پیدا نشد." /> : (
        <table className="table">
          <thead><tr><th>نام</th><th>شماره</th><th>سفارش‌ها</th><th>مجموع پرداختی</th><th>تاریخ عضویت</th></tr></thead>
          <tbody>
            {items.map((c) => (
              <tr key={c.id}>
                <td>{c.fullName}</td>
                <td>{toPersianDigits(c.phone)}</td>
                <td className="num">{toPersianDigits(c.orderCount)}</td>
                <td className="num">{formatToman(c.spent)}</td>
                <td>{formatJalaliPretty(c.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </AdminPage>
  );
}
