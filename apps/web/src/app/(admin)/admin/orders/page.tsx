'use client';

import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { formatJalaliPretty, toPersianDigits } from '@barrow/types';
import { formatOrderFare } from '@/lib/admin/format';
import { AdminEmpty, AdminError, AdminPage } from '@/components/admin/AdminPage';
import { ORDER_STATUS_FA, TIER_FA, badgeClass } from '@/lib/admin/labels';

type Row = {
  id: string;
  orderNumber: string;
  customerName: string;
  courierName: string;
  tier: string;
  originAddress: string;
  destinationAddress: string;
  declaredWeightKg: number;
  quotedPrice: number;
  status: string;
  createdAt: string;
};

export default function OrdersPage() {
  return (
    <Suspense fallback={<div className="admin-empty">در حال بارگذاری…</div>}>
      <Orders />
    </Suspense>
  );
}

function Orders() {
  const params = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [status, setStatus] = useState('');
  const [tier, setTier] = useState('');
  const { data, isLoading, isError } = useQuery<{ items: Row[] }>({
    queryKey: ['admin-orders', q, status, tier],
    queryFn: async () => {
      const qs = new URLSearchParams();
      if (q) qs.set('q', q);
      if (status) qs.set('status', status);
      if (tier) qs.set('tier', tier);
      const res = await fetch(`/api/admin/orders?${qs}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'خطا');
      return json;
    },
  });
  const items = data?.items ?? [];

  return (
    <AdminPage num="۲" title="سفارش‌ها" desc="همه سفارش‌های واقعی سامانه">
      <div className="filter-bar">
        <input className="input" placeholder="جستجوی شماره، نام یا موبایل..." style={{ maxWidth: 300 }} value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="select" style={{ maxWidth: 160 }} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">همه وضعیت‌ها</option>
          <option value="active">در جریان</option>
          <option value="done">تکمیل شده</option>
          <option value="cancelled">لغو شده</option>
        </select>
        <select className="select" style={{ maxWidth: 160 }} value={tier} onChange={(e) => setTier(e.target.value)}>
          <option value="">همه سرویس‌ها</option>
          <option value="four_wheel">گاری</option>
          <option value="hand_cart">چرخ‌دستی</option>
          <option value="two_wheel">دوچرخه</option>
          <option value="on_foot">پیاده</option>
        </select>
      </div>
      {isError ? <AdminError text="دریافت سفارش‌ها ناموفق بود." /> : null}
      {isLoading ? <AdminEmpty text="در حال بارگذاری…" /> : items.length === 0 ? <AdminEmpty text="سفارشی با این فیلتر پیدا نشد." /> : (
        <table className="table">
          <thead><tr><th>شماره</th><th>مشتری</th><th>پیک</th><th>نوع</th><th>مسیر</th><th>وزن</th><th>مبلغ</th><th>وضعیت</th><th>زمان</th></tr></thead>
          <tbody>
            {items.map((o) => (
              <tr key={o.id}>
                <td className="num"><Link href={`/admin/orders/${o.id}`}>{toPersianDigits(o.orderNumber)}</Link></td>
                <td>{o.customerName}</td>
                <td>{o.courierName || '—'}</td>
                <td>{TIER_FA[o.tier] || o.tier}</td>
                <td>{o.originAddress} ← {o.destinationAddress}</td>
                <td>{toPersianDigits(o.declaredWeightKg)} کg</td>
                <td className="num">{formatOrderFare(o)}</td>
                <td><span className={`badge ${badgeClass(o.status)}`}>{ORDER_STATUS_FA[o.status] || o.status}</span></td>
                <td>{formatJalaliPretty(o.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </AdminPage>
  );
}
