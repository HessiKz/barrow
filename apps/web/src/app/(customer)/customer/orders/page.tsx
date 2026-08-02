'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { formatToman, formatJalaliFull, toPersianDigits } from '@barrow/types';

const STATUS_BADGE: Record<string, {label:string;cls:string}> = {
  placed: { label: 'فعال', cls: 'mustard' },
  matched: { label: 'فعال', cls: 'mustard' },
  picked_up: { label: 'فعال', cls: 'mustard' },
  delivered: { label: 'تکمیل', cls: 'success' },
  cancelled: { label: 'لغو', cls: 'danger' },
};
const TIER_ICONS: Record<string, string> = { four_wheel: 'ic-gari', two_wheel: 'ic-dolly', on_foot: 'ic-walk' };

export default function OrdersHistoryPage() {
  const { data: orders } = useQuery({
    queryKey: ['orders'],
    queryFn: async () => (await fetch('/api/orders')).json(),
  });
  const items = Array.isArray(orders) ? orders : [];

  return (
    <>
      <div className="hdr">
        <span className="hdr-brand">بارو</span>
        <span className="hdr-title">سابقه</span>
        <div className="hdr-icon-filter"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" stroke-linejoin="round"><path d="M3 5h18l-7 9v6l-4-2v-4L3 5z"/></svg></div>
      </div>

      <div className="metric-row">
        <div className="metric"><div className="metric-val accent">{toPersianDigits(items.filter((o:any)=>['placed','matched','picked_up'].includes(o.status)).length)}</div><div className="metric-label">فعال</div></div>
        <div className="metric"><div className="metric-val">{toPersianDigits(items.filter((o:any)=>o.status==='delivered').length)}</div><div className="metric-label">تکمیل‌شده</div></div>
        <div className="metric"><div className="metric-val">—</div><div className="metric-label">هزار ت</div></div>
      </div>

      <div className="chips">
        <div className="chip active">همه</div>
        <div className="chip">فعال</div>
        <div className="chip">تکمیل‌شده</div>
        <div className="chip">لغو‌شده</div>
      </div>

      {items.length === 0 && <div className="empty-state">سابقه‌ای یافت نشد.</div>}
      {items.map((o: any) => {
        const badge = STATUS_BADGE[o.status] ?? { label: o.status, cls: 'muted' };
        return (
          <Link key={o.id} href={`/customer/orders/${o.id}`} className="order-row" style={{ textDecoration: 'none' }}>
            <div className="order-icon">
              <svg width="26" height="26" viewBox="0 0 48 48" fill="none" stroke="var(--ink-500)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <rect x="8" y="18" width="22" height="14" rx="2"/><line x1="12" y1="18" x2="12" y2="14"/><line x1="26" y1="18" x2="26" y2="14"/><line x1="8" y1="32" x2="4" y2="38"/><line x1="30" y1="32" x2="34" y2="38"/><circle cx="7" cy="39" r="3"/><circle cx="33" cy="39" r="3"/>
              </svg>
            </div>
            <div className="order-info">
              <div className="order-route">{o.originAddress} ← {o.destinationAddress}</div>
              <div className="order-meta">{o.orderNumber} · {formatJalaliFull(o.createdAt)}</div>
            </div>
            <span className={`badge-status ${badge.cls}`}>{badge.label}</span>
            <div className="order-price">{formatToman(o.quotedPrice)}</div>
          </Link>
        );
      })}

      <style>{`
        .hdr { display: flex; align-items: center; padding: 8px 20px 12px; border-bottom: 1px solid var(--cream-200); gap: 8px; }
        .hdr-brand { font-size: 1.05rem; font-weight: 900; color: var(--accent-600); letter-spacing: -0.02em; }
        .hdr-title { font-size: 1rem; font-weight: 800; color: var(--ink-900); flex: 1; }
        .hdr-icon-filter { color: var(--ink-500); }
        .metric-row { display: flex; padding: 14px 20px; gap: 10px; border-bottom: 1px solid var(--cream-200); }
        .metric { flex: 1; padding: 12px 10px; background: var(--cream-100); border-radius: 8px; border: 1px solid var(--cream-200); text-align: center; }
        .metric-val { font-size: 1.25rem; font-weight: 800; color: var(--ink-900); letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
        .metric-val.accent { color: var(--accent-600); }
        .metric-label { font-size: 0.6rem; color: var(--ink-500); font-weight: 600; margin-top: 3px; }
        .chips { display: flex; gap: 8px; padding: 12px 20px; overflow-x: auto; }
        .chips::-webkit-scrollbar { display: none; }
        .chip { padding: 6px 14px; background: var(--cream-100); border: 1px solid var(--cream-300); border-radius: 999px; font-size: 0.78rem; font-weight: 600; color: var(--ink-500); cursor: pointer; white-space: nowrap; }
        .chip.active { background: var(--accent-600); color: var(--cream-50); border-color: var(--accent-600); }
        .empty-state { padding: 36px 20px; text-align: center; color: var(--ink-500); }
        .order-row { display: flex; align-items: center; padding: 14px 20px; border-bottom: 1px solid var(--cream-200); gap: 12px; color: inherit; }
        .order-row:last-child { border-bottom: none; }
        .order-icon { width: 40px; height: 40px; border-radius: 8px; background: var(--cream-100); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
        .order-info { flex: 1; min-width: 0; }
        .order-route { font-size: 0.82rem; font-weight: 700; color: var(--ink-900); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .order-meta { font-size: 0.68rem; color: var(--ink-500); font-weight: 500; margin-top: 2px; }
        .badge-status { font-size: 0.65rem; font-weight: 700; padding: 3px 10px; border-radius: 6px; display: inline-block; }
        .badge-status.mustard { background: var(--accent-600); color: var(--cream-50); }
        .badge-status.success { background: rgba(74,124,89,0.14); color: var(--success); }
        .badge-status.danger { background: rgba(160,69,69,0.14); color: var(--danger); }
        .badge-status.muted { background: var(--cream-200); color: var(--ink-500); }
        .order-price { font-size: 0.85rem; font-weight: 700; color: var(--ink-900); font-variant-numeric: tabular-nums; flex-shrink: 0; }
      `}</style>
    </>
  );
}
