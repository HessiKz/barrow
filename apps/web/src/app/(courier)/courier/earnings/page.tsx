'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AppHeader } from '@/components/snapp/AppHeader';
import { formatJalaliFull, formatToman, toPersianDigits } from '@barrow/types';
import { formatOrderNumber } from '@/lib/orders/contact';
import { tripInPeriod, type EarnTrip } from '@/lib/courier/earnings';

type Period = 'today' | 'week' | 'month' | 'all';

type Stats = {
  completedTrips?: number;
  todayTrips?: number;
  weekTrips?: number;
  monthTrips?: number;
  totalEarnings?: number;
  todayEarnings?: number;
  weekEarnings?: number;
  monthEarnings?: number;
  walletBalance?: number;
  avgRating?: number;
  trips?: EarnTrip[];
  error?: string;
};

const PERIODS: { key: Period; label: string }[] = [
  { key: 'today', label: 'امروز' },
  { key: 'week', label: 'این هفته' },
  { key: 'month', label: 'این ماه' },
  { key: 'all', label: 'کل' },
];

function tierLabel(t?: string) {
  if (t === 'four_wheel') return 'گاری';
  if (t === 'hand_cart') return 'چرخ‌دستی';
  if (t === 'two_wheel') return 'دوچرخه';
  return 'پیاده';
}

function useCountUp(target: number) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      setValue(target);
      return;
    }
    let from = 0;
    setValue((current) => {
      from = current;
      return current;
    });
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / 720);
      const eased = 1 - (1 - p) ** 3;
      setValue(Math.round(from + (target - from) * eased));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return value;
}

export default function Earnings() {
  const [period, setPeriod] = useState<Period>('week');
  const { data, isLoading, isError } = useQuery<Stats>({
    queryKey: ['courier-stats'],
    queryFn: async () => {
      const res = await fetch('/api/courier/stats');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'دریافت درآمد ناموفق بود');
      return json;
    },
  });

  const earned =
    period === 'today'
      ? data?.todayEarnings ?? 0
      : period === 'week'
        ? data?.weekEarnings ?? 0
        : period === 'month'
          ? data?.monthEarnings ?? 0
          : data?.totalEarnings ?? 0;
  const trips =
    period === 'today'
      ? data?.todayTrips ?? 0
      : period === 'week'
        ? data?.weekTrips ?? 0
        : period === 'month'
          ? data?.monthTrips ?? 0
          : data?.completedTrips ?? 0;
  const shown = useCountUp(data ? earned : 0);
  const rows = (data?.trips ?? []).filter((trip) => tripInPeriod(trip, period));

  return (
    <>
      <AppHeader title="درآمد" brand={false} backHref="/courier" />
      <div className="bx-page bx-earn">
        <div className="bx-earn-hero" key={period}>
          <div className="bx-earn-kicker">{PERIODS.find((p) => p.key === period)?.label}</div>
          <div className="bx-earn-amount">{data ? formatToman(shown) : '—'}</div>
          <div className="bx-earn-sub">
            {toPersianDigits(trips)} سفر تحویل‌شده
            {data?.avgRating ? ` · امتیاز ${toPersianDigits(Number(data.avgRating).toFixed(1))}` : ''}
          </div>
        </div>

        <div className="bx-earn-periods" role="tablist" aria-label="بازه درآمد">
          {PERIODS.map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={period === item.key}
              className={`bx-earn-period${period === item.key ? ' is-active' : ''}`}
              onClick={() => setPeriod(item.key)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="bx-earn-wallet">
          <div>
            <div className="bx-earn-kicker">قابل برداشت</div>
            <strong>{formatToman(data?.walletBalance ?? 0)}</strong>
          </div>
          <Link href="/courier/settings/bank">تسویه</Link>
        </div>

        {isLoading ? <div className="bx-empty">در حال جمع درآمد…</div> : null}
        {isError ? <div className="bx-empty">درآمد خوانده نشد. دوباره وارد این تب شو.</div> : null}

        {!isLoading && !isError && rows.length === 0 ? (
          <div className="bx-empty">
            در این بازه سفر تحویل‌شده‌ای نیست.
            <div className="bx-empty-sub">بعد از ثبت تحویل، سهم همان سفر اینجا می‌آید.</div>
          </div>
        ) : null}

        <div className="bx-earn-list">
          {rows.map((trip, index) => (
            <Link
              key={trip.id}
              href={`/courier/orders/${trip.id}`}
              className="bx-earn-row"
              style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}
            >
              <div>
                <strong>{formatOrderNumber(trip.orderNumber)}</strong>
                <span>
                  {tierLabel(trip.tier)}
                  {trip.deliveredAt ? ` · ${formatJalaliFull(trip.deliveredAt)}` : ''}
                </span>
              </div>
              <div className="bx-earn-row-money">
                <b>{formatToman(trip.earn ?? 0)}</b>
                {trip.fare && trip.earn && trip.fare !== trip.earn ? <small>کرایه {formatToman(trip.fare)}</small> : null}
              </div>
            </Link>
          ))}
        </div>
        {rows.length > 0 && rows.length < trips ? (
          <p className="bx-earn-more">عدد بالا همهٔ سفرهای این بازه است. فهرست، آخرین‌ها را نشان می‌دهد.</p>
        ) : null}
      </div>
    </>
  );
}
