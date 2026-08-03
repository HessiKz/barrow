'use client';

import { useQuery } from '@tanstack/react-query';
import { AppHeader } from '@/components/snapp/AppHeader';
import { AdBanner } from '@/components/ads/AdBanner';
import { formatToman, formatJalaliFull } from '@barrow/types';

export default function WalletPage() {
  const { data: wallet } = useQuery({
    queryKey: ['wallet'],
    queryFn: async () => (await fetch('/api/wallet')).json(),
  });
  const { data: transactions } = useQuery({
    queryKey: ['transactions'],
    queryFn: async () => (await fetch('/api/transactions')).json(),
  });
  const txList = Array.isArray(transactions) ? transactions : [];

  return (
    <>
      <AppHeader title="کیف پول" backHref="/dashboard" brand={false} />
      <div className="bx-page">
        <div className="bx-hero-cta" style={{ textAlign: 'center' }}>
          <p style={{ marginBottom: 8 }}>موجودی قابل استفاده</p>
          <h2 style={{ fontSize: '1.8rem', color: 'var(--accent-600)' }}>
            {wallet ? formatToman(wallet.balance) : '—'}
          </h2>
          <button type="button" className="bx-btn" style={{ marginTop: 16 }}>
            افزایش موجودی
          </button>
        </div>

        <AdBanner slot="wallet" />

        <div className="bx-section-title">تراکنش‌ها</div>
        {txList.length === 0 ? (
          <div className="bx-empty">هنوز تراکنشی ندارید</div>
        ) : (
          <div className="bx-list">
            {txList.map((tx: any) => (
              <div key={tx.id} className="bx-row">
                <div
                  className="bx-row-icon"
                  style={{
                    background:
                      tx.type === 'credit'
                        ? 'color-mix(in srgb, var(--success) 14%, var(--cream-100))'
                        : 'var(--cream-100)',
                    color: tx.type === 'credit' ? 'var(--success)' : 'var(--ink-700)',
                  }}
                >
                  {tx.type === 'credit' ? '↓' : '↑'}
                </div>
                <div className="bx-row-body">
                  <div className="bx-row-title">{tx.description || 'تراکنش'}</div>
                  <div className="bx-row-sub">{tx.createdAt ? formatJalaliFull(tx.createdAt) : ''}</div>
                </div>
                <div
                  className="bx-price"
                  style={{ color: tx.type === 'credit' ? 'var(--success)' : 'var(--ink-900)' }}
                >
                  {tx.type === 'credit' ? '+' : '−'}
                  {formatToman(tx.amount)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
