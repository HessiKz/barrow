'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { toPersianDigits } from '@barrow/types';
import { formatOrderFare, formatToman } from '@/lib/admin/format';
import { relativeTimeFa } from '@/lib/admin/format';
import { AdminEmpty, AdminError, AdminPage } from '@/components/admin/AdminPage';
import { ORDER_STATUS_FA, TIER_FA, badgeClass } from '@/lib/admin/labels';

type Overview = {
  ordersToday: number;
  revenueToday: number;
  onlineCouriers: number;
  totalCouriers: number;
  newCustomers: number;
  weeklyRevenue: { day: string; amount: number }[];
  tierShare: { tier: string; count: number }[];
  recentOrders: { id: string; orderNumber: string; customerName: string; tier: string; quotedPrice: number; status: string }[];
  recentActivity: { text: string; createdAt: string }[];
};

const WEEKDAY = ['ی', 'د', 'س', 'چ', 'پ', 'ج', 'ش'];

export default function AdminDashboard() {
  const { data, isLoading, isError } = useQuery<Overview>({
    queryKey: ['admin-overview'],
    queryFn: async () => {
      const res = await fetch('/api/admin/overview');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'خطا');
      return json;
    },
    refetchInterval: 20_000,
  });

  const week = data?.weeklyRevenue ?? [];
  const maxAmt = Math.max(1, ...week.map((d) => d.amount));
  const totalTiers = (data?.tierShare ?? []).reduce((s, t) => s + t.count, 0) || 1;
  const colors = ['var(--accent-600)', 'var(--accent-500)', 'var(--accent-400)', 'var(--cream-400)'];
  let acc = 0;
  const stops = (data?.tierShare ?? []).map((t, i) => {
    const from = (acc / totalTiers) * 100;
    acc += t.count;
    return `${colors[i % colors.length]} ${from}% ${(acc / totalTiers) * 100}%`;
  });

  return (
    <AdminPage num="۱" title="داشبورد" desc="خلاصه وضعیت واقعی امروز">
      {isError ? <AdminError text="بارگذاری داشبورد ناموفق بود." /> : null}
      <div className="kpi-row">
        <div className="kpi-card"><div className="kpi-label">سفارش‌های امروز</div><div className="kpi-value accent">{toPersianDigits(data?.ordersToday ?? (isLoading ? '…' : 0))}</div></div>
        <div className="kpi-card"><div className="kpi-label">درآمد امروز</div><div className="kpi-value">{data ? formatToman(data.revenueToday) : '—'}</div></div>
        <div className="kpi-card"><div className="kpi-label">پیک‌های آنلاین</div><div className="kpi-value success">{toPersianDigits(data?.onlineCouriers ?? 0)}</div><div className="kpi-trend">از {toPersianDigits(data?.totalCouriers ?? 0)}</div></div>
        <div className="kpi-card"><div className="kpi-label">فرستندگان جدید امروز</div><div className="kpi-value">{toPersianDigits(data?.newCustomers ?? 0)}</div></div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-title">درآمد هفت روز اخیر</div>
          {week.length === 0 ? <AdminEmpty text="هنوز سفارشی ثبت نشده." /> : (
            <div className="bar-chart">
              {week.map((d) => {
                const pct = Math.round((d.amount / maxAmt) * 100);
                const wd = WEEKDAY[new Date(`${d.day}T12:00:00`).getDay()];
                return (
                  <div key={d.day} className="bar-col">
                    <div className="bar-val">{d.amount ? formatToman(d.amount) : '—'}</div>
                    <div className="bar-wrap"><div className="bar" style={{ height: `${Math.max(4, pct)}%` }} /></div>
                    <div className="bar-label">{wd}</div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <div className="card">
          <div className="card-title">توزیع سفارش‌ها</div>
          {(data?.tierShare ?? []).length === 0 ? <AdminEmpty text="توزیعی برای نمایش نیست." /> : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
              <div style={{ width: 140, height: 140, borderRadius: '50%', background: `conic-gradient(${stops.join(',')})`, position: 'relative' }}>
                <span style={{ position: 'absolute', inset: 36, background: 'var(--cream-50)', borderRadius: '50%' }} />
              </div>
              <div>
                {(data?.tierShare ?? []).map((t, i) => (
                  <div key={t.tier} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                    <span style={{ width: 10, height: 10, borderRadius: '50%', background: colors[i % colors.length] }} />
                    <span style={{ fontSize: '0.82rem' }}>{TIER_FA[t.tier] || t.tier} {toPersianDigits(Math.round((t.count / totalTiers) * 100))}٪</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-title">سفارش‌های اخیر</div>
          {(data?.recentOrders ?? []).length === 0 ? <AdminEmpty text="سفارشی نیست." /> : (
            <table className="table"><thead><tr><th>شماره</th><th>مشتری</th><th>نوع</th><th>مبلغ</th><th>وضعیت</th></tr></thead>
              <tbody>
                {data!.recentOrders.map((o) => (
                  <tr key={o.id}>
                    <td className="num"><Link href={`/admin/orders/${o.id}`}>{toPersianDigits(o.orderNumber)}</Link></td>
                    <td>{o.customerName}</td>
                    <td>{TIER_FA[o.tier] || o.tier}</td>
                    <td className="num">{formatOrderFare(o)}</td>
                    <td><span className={`badge ${badgeClass(o.status)}`}>{ORDER_STATUS_FA[o.status] || o.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="card">
          <div className="card-title">فعالیت‌های اخیر</div>
          {(data?.recentActivity ?? []).length === 0 ? <AdminEmpty text="فعالیتی ثبت نشده." /> : data!.recentActivity.map((a, i) => (
            <div key={i} className="activity-item">
              <div className="activity-dot" />
              <div>
                <div className="activity-text">{toPersianDigits(a.text)}</div>
                <div className="activity-meta">{relativeTimeFa(a.createdAt)}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </AdminPage>
  );
}
