'use client';

import { use } from 'react';
import { useQuery } from '@tanstack/react-query';
import Map from '@/components/shared/Map';
import { formatToman } from '@barrow/types';

const STEPS = [
  { label: 'ثبت\nسفارش' },
  { label: 'انتخاب\nپیک' },
  { label: 'دریافت\nبار' },
  { label: 'در حال\nتحویل' },
  { label: 'تحویل\nداده شد' },
];

export default function TrackPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: order } = useQuery({
    queryKey: ['order', id],
    queryFn: async () => (await fetch(`/api/orders/${id}`)).json(),
  });

  const { data: route } = useQuery({
    queryKey: ['route', id], enabled: !!order,
    queryFn: async () => (await fetch(`/api/maps/direction?originLat=${order.originLat}&originLng=${order.originLng}&destLat=${order.destLat}&destLng=${order.destLng}`)).json(),
  });

  if (!order) return <div className="px-5 py-10 text-center text-ink-500 text-sm">در حال بارگذاری...</div>;

  const stepIdx = ['placed', 'matched', 'picked_up', 'in_transit', 'delivered'].indexOf(order.status);
  const polyline: [number, number][] = route?.coords ?? [];

  const statusBadgeText = (s: string) => {
    const map: Record<string, string> = { placed: 'در انتظار پیک', matched: 'پیک یافت شد', picked_up: 'در حال دریافت بار', in_transit: 'در مسیر تحویل', delivered: 'تحویل داده شد' };
    return map[s] || s;
  };

  const tierLabel = (t: string) => t === 'four_wheel' ? 'گاری' : t === 'two_wheel' ? 'دوچرخ' : t === 'on_foot' ? 'پیاده' : '';

  return (
    <>
      <div className="hdr" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 20px 12px', borderBottom: '1px solid var(--cream-200)' }}>
        <button className="back" type="button" onClick={() => window.history.back()} style={{ fontSize: '1.8rem', fontWeight: 600, color: 'var(--accent-600)', cursor: 'pointer', lineHeight: 1 }}>‹</button>
        <span style={{ fontSize: '1rem', fontWeight: 800, flex: 1 }}>{order.orderNumber}</span>
        <span className="badge-mustard">{statusBadgeText(order.status)}</span>
      </div>

      <div className="relative h-[240px] bg-cream-100" style={{ backgroundImage: 'repeating-linear-gradient(0deg,transparent,transparent 40px,var(--cream-200) 40px,var(--cream-200) 41px),repeating-linear-gradient(90deg,transparent,transparent 40px,var(--cream-200) 40px,var(--cream-200) 41px)' }}>
        <Map center={[order.originLat, order.originLng]} markers={[
          { lat: order.originLat, lng: order.originLng, label: 'مبدأ', icon: 'start' },
          { lat: order.destLat, lng: order.destLng, label: 'مقصد', icon: 'end' },
        ]} polyline={polyline} />
      </div>

      <div className="px-5 py-4">
        {order.status === 'placed' ? (
          <div className="text-center py-6 text-ink-500" style={{ fontSize: '.85rem', fontWeight: 600 }}>در انتظار انتخاب پیک...</div>
        ) : (
          <div className="flex items-center gap-3 pb-3.5 border-b border-cream-200 mb-3.5">
            <div style={{ width: 40, height: 40, borderRadius: 8, background: 'var(--cream-200)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width="26" height="26" viewBox="0 0 48 48" fill="none" stroke="var(--ink-500)" strokeWidth="1.8"><rect x="8" y="18" width="22" height="14" rx="2"/><line x1="12" y1="18" x2="12" y2="14"/><line x1="26" y1="18" x2="26" y2="14"/><line x1="8" y1="32" x2="4" y2="38"/><line x1="30" y1="32" x2="34" y2="38"/><circle cx="7" cy="39" r="3"/><circle cx="33" cy="39" r="3"/></svg>
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 800, color: 'var(--ink-900)' }}>پیک</div>
              <div className="text-xs">{tierLabel(order.tier)}</div>
            </div>
          </div>
        )}

        <div className="label" style={{ marginBottom: 10 }}>مراحل سفارش</div>
        <div className="stepper">
          {STEPS.map((s, i) => {
            const done = stepIdx >= i;
            const current = stepIdx === i;
            return (
              <div key={i} className={`step ${done ? 'done' : ''} ${current ? 'current' : ''}`}>
                <div className="step-dot">{done ? '✓' : current ? '●' : ''}</div>
                <div className="step-label">{s.label}</div>
              </div>
            );
          })}
        </div>

        {order.status !== 'placed' && (
          <div className="flex gap-2 mt-4">
            <button className="btn-primary" style={{ padding: 14 }}>📞 تماس</button>
            <button className="btn-outline" style={{ padding: 14, background: 'var(--cream-50)', color: 'var(--ink-900)', border: '1px solid var(--accent-600)', borderRadius: 8, fontWeight: 700, cursor: 'pointer' }}>💬 پیام</button>
          </div>
        )}
      </div>

      <style>{`
        .text-xs { font-size: 0.72rem; color: var(--ink-500); }
        .badge-mustard { display: inline-block; font-size: 0.7rem; font-weight: 700; padding: 3px 10px; border-radius: 6px; background: var(--accent-600); color: var(--cream-50); }
        .label { font-size: 0.72rem; font-weight: 700; color: var(--ink-500); letter-spacing: 0.08em; }
        .stepper { display: flex; justify-content: space-between; position: relative; padding: 0 4px; }
        .stepper::before { content: ''; position: absolute; top: 8px; left: 4px; right: 4px; height: 2px; background: var(--cream-200); }
        .step { position: relative; z-index: 2; display: flex; flex-direction: column; align-items: center; gap: 6px; }
        .step-dot { width: 18px; height: 18px; border-radius: 4px; background: var(--cream-200); display: flex; align-items: center; justify-content: center; font-size: 0.6rem; font-weight: 700; }
        .step.done .step-dot { background: var(--accent-600); color: var(--cream-50); }
        .step.current .step-dot { background: var(--accent-500); color: var(--cream-50); }
        .step-label { font-size: 0.6rem; font-weight: 600; color: var(--ink-500); text-align: center; line-height: 1.2; }
        .step.done .step-label { color: var(--ink-700); }
        .step.current .step-label { color: var(--accent-600); font-weight: 700; }
        .btn-primary { width: 100%; padding: 16px; background: var(--accent-600); color: var(--cream-50); font-size: 0.95rem; font-weight: 700; border: none; border-radius: 8px; cursor: pointer; font-family: 'Vazirmatn', sans-serif; }
      `}</style>
    </>
  );
}
