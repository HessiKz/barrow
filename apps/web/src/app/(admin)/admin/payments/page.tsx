'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { formatJalaliPretty, toPersianDigits } from '@barrow/types';
import { formatToman } from '@/lib/admin/format';
import { AdminEmpty, AdminError, AdminPage } from '@/components/admin/AdminPage';
import { PAY_METHOD_FA, PAY_STATUS_FA, badgeClass } from '@/lib/admin/labels';

type Row = {
  id: string;
  ref: string;
  method: string;
  amount: number;
  status: string;
  customerName: string;
  courierName: string;
  orderNumber: string;
  orderId: string;
  createdAt: string;
};

export default function Payments() {
  const { data, isLoading, isError } = useQuery<{ items: Row[] }>({
    queryKey: ['admin-payments'],
    queryFn: async () => {
      const res = await fetch('/api/admin/payments');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'خطا');
      return json;
    },
  });
  const items = data?.items ?? [];

  return (
    <AdminPage num="۱۲" title="پرداخت‌ها" desc="تراکنش‌های درگاه و پرداخت سفارش">
      {isError ? <AdminError text="دریافت پرداخت‌ها ناموفق بود." /> : null}
      {isLoading ? <AdminEmpty text="در حال بارگذاری…" /> : items.length === 0 ? <AdminEmpty text="پرداختی ثبت نشده." /> : (
        <table className="table">
          <thead><tr><th>مرجع</th><th>نوع</th><th>مبلغ</th><th>از</th><th>به</th><th>سفارش</th><th>تاریخ</th><th>وضعیت</th></tr></thead>
          <tbody>
            {items.map((p) => (
              <tr key={p.id + p.ref}>
                <td className="num">{toPersianDigits(p.ref)}</td>
                <td>{PAY_METHOD_FA[p.method] || p.method}</td>
                <td className="num">{formatToman(p.amount)}</td>
                <td>{p.customerName}</td>
                <td>{p.courierName || '—'}</td>
                <td><Link href={`/admin/orders/${p.orderId}`}>{toPersianDigits(p.orderNumber)}</Link></td>
                <td>{formatJalaliPretty(p.createdAt)}</td>
                <td><span className={`badge ${badgeClass(p.status)}`}>{PAY_STATUS_FA[p.status] || p.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </AdminPage>
  );
}
