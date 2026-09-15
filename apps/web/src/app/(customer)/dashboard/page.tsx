'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from '@/lib/motion/navigation';
import { useQuery } from '@tanstack/react-query';
import { AppHeader } from '@/components/snapp/AppHeader';
import { AdBanner } from '@/components/ads/AdBanner';
import { GariIcon, HandCartIcon, DollyIcon, WalkIcon, TierIcon } from '@/components/icons/TierIcon';
import { useOrderDraft, type Tier } from '@/lib/store/order-draft';
import { preloadMapAssets } from '@/lib/maps/neshan';

const ACTIVE = ['placed', 'matched', 'picked_up', 'in_transit', 'weight_dispute_pending'];

const SERVICES: Array<{
  id: string;
  tier: Tier;
  label: string;
  hint: string;
  Icon: typeof GariIcon;
}> = [
  { id: 'gari', tier: 'four_wheel', label: 'گاری', hint: 'بار بزرگ‌تر', Icon: GariIcon },
  { id: 'hand-cart', tier: 'hand_cart', label: 'چرخ‌دستی', hint: 'بار متوسط', Icon: HandCartIcon },
  { id: 'bike', tier: 'two_wheel', label: 'دوچرخه', hint: 'متوسط و سریع', Icon: DollyIcon },
  { id: 'walk', tier: 'on_foot', label: 'پیاده', hint: 'سبک و نزدیک', Icon: WalkIcon },
];

function statusLabel(s: string) {
  const map: Record<string, string> = {
    placed: 'در انتظار سفیر',
    matched: 'سفیر پیدا شد',
    picked_up: 'دریافت شد',
    in_transit: 'در مسیر',
    delivered: 'تحویل شد',
    cancelled: 'لغو شد',
    weight_dispute_pending: 'اختلاف وزن',
  };
  return map[s] || s;
}

function displayName(profile: { fullName?: string | null; phone?: string } | undefined) {
  const n = profile?.fullName?.trim();
  if (n) return n;
  return 'فرستنده';
}

export default function CustomerDashboard() {
  const router = useRouter();
  const setTier = useOrderDraft((s) => s.setTier);
  const { data: profile } = useQuery({
    queryKey: ['profile'],
    queryFn: async () => (await fetch('/api/auth/me')).json(),
  });
  const { data: orders } = useQuery({
    queryKey: ['orders'],
    queryFn: async () => (await fetch('/api/orders')).json(),
  });

  const list = Array.isArray(orders) ? orders : [];
  const active = list.find((o: { status: string }) => ACTIVE.includes(o.status));
  const name = displayName(profile);

  const startOrder = (tier?: Tier) => {
    if (tier) setTier(tier);
    router.push('/order');
  };

  useEffect(() => {
    const idle = window.requestIdleCallback;
    if (typeof idle === 'function') {
      const id = idle(() => { void preloadMapAssets(); });
      return () => window.cancelIdleCallback(id);
    }
    const t = window.setTimeout(() => { void preloadMapAssets(); }, 400);
    return () => window.clearTimeout(t);
  }, []);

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
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: '0.78rem', color: 'var(--ink-500)', fontWeight: 600 }}>سلام</div>
          <div style={{ fontSize: '1.2rem', fontWeight: 900, color: 'var(--ink-900)' }}>{name}</div>
        </div>

        {active ? (
          <>
            <div className="bx-section-title" style={{ marginTop: 0 }}>
              <span>سفارش فعال</span>
              <Link href={`/order/track/${active.id}`}>پیگیری</Link>
            </div>
            <Link
              href={`/order/track/${active.id}`}
              className="bx-row"
              style={{ borderColor: 'color-mix(in srgb, var(--accent-600) 30%, var(--cream-200))', marginBottom: 14 }}
            >
              <div
                className="bx-row-icon"
                style={{
                  background: 'color-mix(in srgb, var(--accent-600) 12%, var(--cream-100))',
                  color: 'var(--accent-600)',
                }}
              >
                <TierIcon tier={(active.tier as Tier) || 'on_foot'} size={28} />
              </div>
              <div className="bx-row-body">
                <div className="bx-row-title">
                  {active.originAddress} → {active.destinationAddress}
                </div>
                <div className="bx-row-sub">{active.orderNumber}</div>
              </div>
              <div className="bx-row-meta">
                <span className="bx-badge bx-badge-live">{statusLabel(active.status)}</span>
              </div>
            </Link>

            <div className="bx-hero-cta">
              <h2>بازم مرسوله داری؟</h2>
              <p>سرویس را انتخاب کن و ارسال بعدی را شروع کن.</p>
              <div className="bx-home-services">
                {SERVICES.map(({ id, tier, label, hint, Icon }) => (
                  <button key={id} type="button" className="bx-home-service" onPointerEnter={() => void preloadMapAssets()} onClick={() => startOrder(tier)}>
                    <span className="bx-home-service-icon">
                      <Icon size={48} />
                    </span>
                    <span className="bx-home-service-copy">
                      <span className="bx-home-service-label">{label}</span>
                      <span className="bx-home-service-hint">{hint}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : (
          <div className="bx-hero-cta">
            <h2>کجا می‌فرستی؟</h2>
            <p>سرویس را انتخاب کن، مبدأ و مقصد را مشخص کن و سفیر را زنده دنبال کن.</p>
            <div className="bx-home-services">
              {SERVICES.map(({ id, tier, label, hint, Icon }) => (
                <button key={id} type="button" className="bx-home-service" onPointerEnter={() => void preloadMapAssets()} onClick={() => startOrder(tier)}>
                  <span className="bx-home-service-icon">
                    <Icon size={48} />
                  </span>
                  <span className="bx-home-service-copy">
                    <span className="bx-home-service-label">{label}</span>
                    <span className="bx-home-service-hint">{hint}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        <AdBanner slot="home_below_cta" />
      </div>

      <style>{`
        .bx-home-services {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 10px;
          margin-top: 16px;
        }
        .bx-home-service {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 8px;
          padding: 14px 10px 12px;
          border: 1px solid color-mix(in srgb, var(--cream-300) 80%, transparent);
          border-radius: 16px;
          background: color-mix(in srgb, var(--cream-50) 88%, #fff);
          cursor: pointer;
          font-family: inherit;
          transition: transform 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
        }
        .bx-home-service:active { transform: scale(0.98); }
        .bx-home-service:hover {
          border-color: color-mix(in srgb, var(--accent-600) 35%, var(--cream-300));
          box-shadow: 0 8px 20px color-mix(in srgb, var(--ink-900) 8%, transparent);
        }
        .bx-home-service-icon {
          width: 48px;
          height: 48px;
          display: grid;
          place-items: center;
          overflow: hidden;
          background: transparent;
          line-height: 0;
        }
        .bx-home-service-copy {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 3px;
        }
        .bx-home-service-label {
          font-size: 0.82rem;
          font-weight: 800;
          color: var(--ink-900);
        }
        .bx-home-service-hint {
          font-size: 0.68rem;
          font-weight: 600;
          color: var(--ink-500);
          text-align: center;
          line-height: 1.35;
        }
      `}</style>
    </>
  );
}
