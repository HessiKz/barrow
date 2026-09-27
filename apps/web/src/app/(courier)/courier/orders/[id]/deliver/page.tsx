'use client';

import { use, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@/lib/motion/navigation';
import { AppHeader } from '@/components/snapp/AppHeader';
import { formatToman } from '@barrow/types';
import { formatOrderNumber } from '@/lib/orders/contact';

export default function DeliverPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const qc = useQueryClient();
  const [error, setError] = useState('');

  const { data: order, isLoading } = useQuery({
    queryKey: ['order', id],
    queryFn: async () => {
      const r = await fetch(`/api/orders/${id}`);
      if (!r.ok) throw new Error('load failed');
      return r.json();
    },
  });

  const deliver = useMutation({
    mutationFn: async () => {
      const r = await fetch(`/api/orders/${id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'delivered' }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        throw new Error(data?.error || 'تحویل ثبت نشد');
      }
      return data;
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['order', id] }),
        qc.invalidateQueries({ queryKey: ['courier-orders'] }),
        qc.invalidateQueries({ queryKey: ['courier-stats'] }),
        qc.invalidateQueries({ queryKey: ['orders-available'] }),
      ]);
      router.replace('/courier');
    },
    onError: (err: Error) => setError(err.message || 'خطا در ثبت تحویل'),
  });

  if (isLoading) {
    return (
      <div className="bx-page" style={{ textAlign: 'center', color: 'var(--ink-500)', paddingTop: 48 }}>
        در حال بارگذاری…
      </div>
    );
  }

  if (!order?.id) {
    return (
      <>
        <AppHeader title="تأیید تحویل" brand={false} backHref="/courier" />
        <div className="bx-page">
          <div className="bx-empty">سفارش پیدا نشد</div>
        </div>
      </>
    );
  }

  const canDeliver = order.status === 'in_transit';

  return (
    <>
      <AppHeader title="تأیید تحویل" brand={false} backHref={`/courier/orders/${id}`} />
      <div className="bx-page">
        <div className="bx-panel" style={{ textAlign: 'center', marginBottom: 14 }}>
          <div
            style={{
              width: 72,
              height: 72,
              margin: '8px auto 12px',
              borderRadius: '50%',
              display: 'grid',
              placeItems: 'center',
              background: 'var(--accent-600)',
              color: 'var(--cream-50)',
            }}
          >
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12l4 4L19 7" />
            </svg>
          </div>
          <div style={{ fontWeight: 900, color: 'var(--accent-600)', marginBottom: 6 }}>
            {formatOrderNumber(order.orderNumber)}
          </div>
          <div className="bx-row-sub">
            {canDeliver
              ? 'با تأیید، سفارش به‌عنوان تحویل‌شده ثبت می‌شود.'
              : `وضعیت فعلی «${order.status}» است و قابل تحویل نیست.`}
          </div>
        </div>

        <div className="bx-panel" style={{ marginBottom: 14 }}>
          <div className="bx-row" style={{ padding: '8px 0' }}>
            <span className="bx-row-sub">مبدأ</span>
            <span style={{ fontWeight: 700, textAlign: 'left', maxWidth: '62%' }}>{order.originAddress}</span>
          </div>
          <div className="bx-row" style={{ padding: '8px 0' }}>
            <span className="bx-row-sub">مقصد</span>
            <span style={{ fontWeight: 700, textAlign: 'left', maxWidth: '62%' }}>{order.destinationAddress}</span>
          </div>
          <div className="bx-row" style={{ padding: '8px 0', borderBottom: 'none' }}>
            <span className="bx-row-sub">کرایه</span>
            <span className="bx-price">{formatToman(order.quotedPrice)}</span>
          </div>
        </div>

        {error ? (
          <div className="bx-panel" style={{ marginBottom: 12, borderColor: 'var(--danger)', color: 'var(--danger)' }}>
            {error}
          </div>
        ) : null}

        <button
          type="button"
          className="bx-btn"
          disabled={!canDeliver || deliver.isPending}
          onClick={() => {
            setError('');
            deliver.mutate();
          }}
        >
          {deliver.isPending ? 'در حال ثبت…' : 'تأیید تحویل و پایان سفارش'}
        </button>
      </div>
    </>
  );
}
