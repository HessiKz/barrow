'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toPersianDigits } from '@barrow/types';
import { formatToman } from '@/lib/admin/format';
import { AdminEmpty, AdminError, AdminPage } from '@/components/admin/AdminPage';
import { TIER_FA } from '@/lib/admin/labels';

type Row = {
  userId: string;
  fullName: string;
  phone: string;
  tier: string;
  rating?: number | null;
  totalTrips: number;
  earnings: number;
  isOnline: boolean;
};

export default function Couriers() {
  const [q, setQ] = useState('');
  const [online, setOnline] = useState('');
  const [tier, setTier] = useState('');
  const { data, isLoading, isError } = useQuery<{ items: Row[] }>({
    queryKey: ['admin-couriers', q, online, tier],
    queryFn: async () => {
      const qs = new URLSearchParams();
      if (q) qs.set('q', q);
      if (online) qs.set('online', online);
      if (tier) qs.set('tier', tier);
      const res = await fetch(`/api/admin/couriers?${qs}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'خطا');
      return json;
    },
  });
  const items = data?.items ?? [];

  return (
    <AdminPage num="۶" title="سفیران" desc="پیک‌های ثبت‌نام‌شده با وضعیت واقعی">
      <div className="filter-bar">
        <input className="input" placeholder="جستجوی نام یا موبایل..." style={{ maxWidth: 250 }} value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="select" value={online} onChange={(e) => setOnline(e.target.value)}>
          <option value="">همه وضعیت‌ها</option>
          <option value="online">آنلاین</option>
          <option value="offline">آفلاین</option>
        </select>
        <select className="select" value={tier} onChange={(e) => setTier(e.target.value)}>
          <option value="">همه نوع‌ها</option>
          <option value="four_wheel">گاری</option>
          <option value="hand_cart">چرخ‌دستی</option>
          <option value="two_wheel">دوچرخه</option>
          <option value="on_foot">پیاده</option>
        </select>
      </div>
      {isError ? <AdminError text="دریافت فهرست سفیران ناموفق بود." /> : null}
      {isLoading ? <AdminEmpty text="در حال بارگذاری…" /> : items.length === 0 ? <AdminEmpty text="سفیری با این فیلتر نیست." /> : (
        <table className="table">
          <thead><tr><th>نام</th><th>شماره</th><th>نوع</th><th>امتیاز</th><th>سفرها</th><th>درآمد</th><th>وضعیت</th><th /></tr></thead>
          <tbody>
            {items.map((c) => (
              <tr key={c.userId}>
                <td>{c.fullName}</td>
                <td>{toPersianDigits(c.phone)}</td>
                <td>{TIER_FA[c.tier] || c.tier}</td>
                <td>{c.rating != null ? `★ ${toPersianDigits(c.rating.toFixed(1))}` : '—'}</td>
                <td className="num">{toPersianDigits(c.totalTrips)}</td>
                <td className="num">{formatToman(c.earnings)}</td>
                <td><span className={`badge ${c.isOnline ? 'success' : 'muted'}`}>{c.isOnline ? 'آنلاین' : 'آفلاین'}</span></td>
                <td><Link className="btn btn-sm btn-outline" href={`/admin/couriers/${c.userId}`}>مشاهده</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </AdminPage>
  );
}
