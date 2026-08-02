'use client';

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

  const gross =
    period === 'today'
      ? stats?.todayEarnings ?? 0
      : period === 'week'
        ? stats?.weekEarnings ?? stats?.totalEarnings ?? 0
        : period === 'month'
          ? stats?.monthEarnings ?? stats?.totalEarnings ?? 0
          : stats?.totalEarnings ?? 0;
  const fee = Math.round(gross * 0.03);
  const net = Math.max(0, gross - fee);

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
          <div className="bx-panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid var(--cream-200)' }}>
              <span style={{ color: 'var(--ink-500)', fontWeight: 600 }}>درآمد ناخالص</span>
              <strong>{formatToman(gross)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid var(--cream-200)' }}>
              <span style={{ color: 'var(--ink-500)', fontWeight: 600 }}>کسر کارمزد</span>
              <strong style={{ color: 'var(--danger)' }}>−{formatToman(fee)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0 4px' }}>
              <span style={{ color: 'var(--ink-500)', fontWeight: 600 }}>خالص دریافتی</span>
              <strong className="bx-price" style={{ fontSize: '1.05rem' }}>{formatToman(net)}</strong>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
