'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AppHeader } from '@/components/snapp/AppHeader';
import { formatToman } from '@barrow/types';

type Period = 'today' | 'week' | 'month' | 'all';

export default function Earnings() {
  const [period, setPeriod] = useState<Period>('week');
  const { data: stats } = useQuery({
    queryKey: ['courier-stats'],
    queryFn: async () => (await fetch('/api/courier/stats')).json(),
  });

  const earned =
    period === 'today'
      ? stats?.todayEarnings ?? 0
      : period === 'week'
        ? stats?.weekEarnings ?? 0
        : period === 'month'
          ? stats?.monthEarnings ?? 0
          : stats?.totalEarnings ?? 0;

  return (
    <>
      <AppHeader title="درآمد" brand={false} backHref="/courier" />
      <div className="bx-page">
        <div className="bx-chip-row" style={{ marginBottom: 14 }}>
          {(
            [
              ['today', 'امروز'],
              ['week', 'هفته'],
              ['month', 'ماه'],
              ['all', 'کل'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`bx-chip${period === key ? ' is-active' : ''}`}
              onClick={() => setPeriod(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {!stats ? (
          <div className="bx-empty">در حال بارگذاری…</div>
        ) : (
          <>
            <div className="bx-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid var(--cream-200)' }}>
                <span style={{ color: 'var(--ink-500)', fontWeight: 600 }}>درآمد این بازه</span>
                <strong className="bx-price" style={{ fontSize: '1.05rem' }}>{formatToman(earned)}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid var(--cream-200)' }}>
                <span style={{ color: 'var(--ink-500)', fontWeight: 600 }}>سفرهای تحویل‌شده</span>
                <strong>{(stats.completedTrips ?? 0).toLocaleString('fa-IR')}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0 4px' }}>
                <span style={{ color: 'var(--ink-500)', fontWeight: 600 }}>موجودی کیف پول</span>
                <strong>{formatToman(stats.walletBalance ?? 0)}</strong>
              </div>
            </div>
            <Link href="/courier/settings/bank" className="bx-btn bx-btn-ghost" style={{ display: 'block', textAlign: 'center', marginTop: 14, textDecoration: 'none' }}>
              تسویه به حساب بانکی
            </Link>
          </>
        )}
      </div>
    </>
  );
}
