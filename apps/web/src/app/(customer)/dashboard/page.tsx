'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { AppHeader } from '@/components/snapp/AppHeader';
import { GariIcon, DollyIcon, WalkIcon } from '@/components/icons/TierIcon';
import { formatToman } from '@barrow/types';

const ACTIVE = ['placed', 'matched', 'picked_up', 'in_transit', 'weight_dispute_pending'];

function statusLabel(s: string) {
  const map: Record<string, string> = {
    placed: 'در انتظار پیک',
    matched: 'پیک پیدا شد',
    picked_up: 'دریافت شد',
    in_transit: 'در مسیر',
    delivered: 'تحویل شد',
    cancelled: 'لغو شد',
  };
  return map[s] || s;
}

export default function CustomerDashboard() {
  const router = useRouter();
  const { data: profile } = useQuery({
    queryKey: ['profile'],
    queryFn: async () => (await fetch('/api/auth/me')).json(),
  });
  const { data: orders } = useQuery({
    queryKey: ['orders'],
    queryFn: async () => (await fetch('/api/orders')).json(),
  });
  const { data: wallet } = useQuery({
    queryKey: ['wallet'],
    queryFn: async () => (await fetch('/api/wallet')).json(),
  });

  const list = Array.isArray(orders) ? orders : [];
  const active = list.find((o: any) => ACTIVE.includes(o.status));
  const recent = list.slice(0, 4);
  const name = profile?.fullName || profile?.phone || 'کاربر';

  return (
    <>
      <AppHeader
        right={
          <Link href="/customer/notifications" className="bx-icon-btn" aria-label="اعلان‌ها">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="M12 3a6 6 0 0 1 6 6c0 4 2 6 2 6H4s2-2 2-6a6 6 0 0 1 6-6z" />
              <path d="M10 19a2 2 0 0 0 4 0" />
            </svg>
          </Link>
        }
      />

      <div className="bx-page">
        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: '0.78rem', color: 'var(--ink-500)', fontWeight: 600 }}>سلام</div>
          <div style={{ fontSize: '1.15rem', fontWeight: 900, color: 'var(--ink-900)' }}>{name}</div>
        </div>

        <div className="bx-hero-cta">
          <h2>کجا می‌فرستی؟</h2>
          <p>مبدأ و مقصد را مشخص کن، سرویس را انتخاب کن و پیک را زنده دنبال کن.</p>
          <button type="button" className="bx-btn" onClick={() => router.push('/order')}>
            درخواست ارسال بار
          </button>
        </div>

        <div className="bx-section-title">سرویس‌ها</div>
        <div className="bx-service-grid">
          <button type="button" className="bx-service" onClick={() => router.push('/order')}>
            <span className="bx-service-icon"><GariIcon size={26} /></span>
            گاری
          </button>
          <button type="button" className="bx-service" onClick={() => router.push('/order')}>
            <span className="bx-service-icon"><DollyIcon size={26} /></span>
            دوچرخ
          </button>
          <button type="button" className="bx-service" onClick={() => router.push('/order')}>
            <span className="bx-service-icon"><WalkIcon size={26} /></span>
            پیاده
          </button>
        </div>

        {active && (
          <>
            <div className="bx-section-title">
              <span>سفر فعال</span>
              <Link href={`/order/track/${active.id}`}>پیگیری</Link>
            </div>
            <Link href={`/order/track/${active.id}`} className="bx-row" style={{ borderColor: 'color-mix(in srgb, var(--accent-600) 30%, var(--cream-200))' }}>
              <div className="bx-row-icon" style={{ background: 'color-mix(in srgb, var(--accent-600) 12%, var(--cream-100))', color: 'var(--accent-600)' }}>
                <GariIcon size={22} />
              </div>
              <div className="bx-row-body">
                <div className="bx-row-title">{active.originAddress} → {active.destinationAddress}</div>
                <div className="bx-row-sub">{active.orderNumber}</div>
              </div>
              <div className="bx-row-meta">
                <span className="bx-badge bx-badge-live">{statusLabel(active.status)}</span>
              </div>
            </Link>
          </>
        )}

        <div className="bx-section-title">
          <span>کیف پول</span>
          <Link href="/customer/wallet">مدیریت</Link>
        </div>
        <div className="bx-panel" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <div style={{ fontSize: '0.72rem', color: 'var(--ink-500)', fontWeight: 600 }}>موجودی</div>
            <div className="bx-price" style={{ fontSize: '1.15rem', marginTop: 4 }}>
              {wallet ? formatToman(wallet.balance) : '—'}
            </div>
          </div>
          <Link href="/customer/wallet" className="bx-btn bx-btn-ghost" style={{ width: 'auto', minHeight: 40, padding: '8px 14px', fontSize: '0.8rem' }}>
            افزایش
          </Link>
        </div>

        <div className="bx-section-title">
          <span>سفرهای اخیر</span>
          <Link href="/customer/orders">همه</Link>
        </div>
        {recent.length === 0 ? (
          <div className="bx-empty">هنوز سفری ثبت نکرده‌اید</div>
        ) : (
          <div className="bx-list">
            {recent.map((o: any) => (
              <Link key={o.id} href={`/customer/orders/${o.id}`} className="bx-row">
                <div className="bx-row-icon"><DollyIcon size={22} /></div>
                <div className="bx-row-body">
                  <div className="bx-row-title">{o.originAddress} → {o.destinationAddress}</div>
                  <div className="bx-row-sub">{statusLabel(o.status)}</div>
                </div>
                <div className="bx-row-meta">
                  <div className="bx-price">{formatToman(o.quotedPrice)}</div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
