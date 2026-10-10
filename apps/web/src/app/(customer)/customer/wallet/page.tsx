'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AppHeader } from '@/components/snapp/AppHeader';
import { AdBanner } from '@/components/ads/AdBanner';
import { formatToman, formatJalaliFull, fromPersianDigits, toPersianDigits } from '@barrow/types';

const PRESETS = [20000, 50000, 100000];

export default function WalletPage() {
  const [amount, setAmount] = useState('50000');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { data: wallet } = useQuery({
    queryKey: ['wallet'],
    queryFn: async () => (await fetch('/api/wallet')).json(),
  });
  const { data: transactions } = useQuery({
    queryKey: ['transactions'],
    queryFn: async () => (await fetch('/api/transactions')).json(),
  });
  const txList = Array.isArray(transactions) ? transactions : [];
  const parsed = Number(fromPersianDigits(amount).replace(/[^\d]/g, '')) || 0;

  const topUp = async (toman: number) => {
    setError('');
    setBusy(true);
    try {
      const r = await fetch('/api/payments/zarinpal/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: toman }),
      });
      const data = await r.json();
      if (!r.ok || !data.paymentUrl) {
        throw new Error(data.error ?? 'اتصال به درگاه ناموفق بود');
      }
      window.location.href = data.paymentUrl;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'شارژ ناموفق بود');
      setBusy(false);
    }
  };

  return (
    <>
      <AppHeader title="کیف پول" backHref="/dashboard" brand={false} />
      <div className="bx-page">
        <div className="bx-hero-cta" style={{ textAlign: 'center' }}>
          <p style={{ marginBottom: 8 }}>موجودی قابل استفاده</p>
          <h2 style={{ fontSize: '1.8rem', color: 'var(--accent-600)' }}>
            {wallet ? formatToman(wallet.balance) : '—'}
          </h2>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 16, flexWrap: 'wrap' }}>
            {PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                className="bx-btn bx-btn-ghost"
                disabled={busy}
                onClick={() => setAmount(String(p))}
              >
                {formatToman(p)}
              </button>
            ))}
          </div>
          <input
            className="bx-input"
            type="text"
            inputMode="numeric"
            value={toPersianDigits(amount)}
            onChange={(e) => setAmount(fromPersianDigits(e.target.value).replace(/[^\d]/g, ''))}
            style={{ marginTop: 12, textAlign: 'center', direction: 'ltr' }}
            aria-label="مبلغ شارژ"
          />
          <button
            type="button"
            className="bx-btn"
            style={{ marginTop: 16 }}
            disabled={busy || parsed < 1000}
            onClick={() => void topUp(parsed)}
          >
            {busy ? 'در حال اتصال به درگاه…' : 'افزایش موجودی'}
          </button>
          {error ? <p className="bx-row-sub" style={{ color: 'var(--danger)', marginTop: 8 }}>{error}</p> : null}
        </div>

        <AdBanner slot="wallet" />

        <div className="bx-section-title">تراکنش‌ها</div>
        {txList.length === 0 ? (
          <div className="bx-empty">هنوز تراکنشی ندارید</div>
        ) : (
          <div className="bx-list">
            {txList.map((tx: { id: string; type: string; description?: string; createdAt?: string; amount: number }) => (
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
