'use client';

import { useQuery } from '@tanstack/react-query';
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
      <div className="hdr"><button className="back" type="button" onClick={() => window.history.back()}>‹</button><span className="hdr-title">کیف پول</span></div>
      <div className="px-5 py-4">
        <div className="card-accent text-center" style={{ marginBottom: 14 }}>
          <div className="text-xs" style={{ marginBottom: 6 }}>موجودی کیف پول</div>
          <div style={{ fontSize: '2rem', fontWeight: 900, color: 'var(--accent-600)', marginBottom: 12 }}>{wallet ? formatToman(wallet.balance) : '—'}</div>
          <button className="btn-sm-mustard">افزایش موجودی</button>
        </div>
        <div className="chips" style={{ paddingLeft: 0, paddingRight: 0 }}>
          <div className="chip active">تراکنش‌ها</div>
          <div className="chip">شارژها</div>
        </div>
        {txList.length === 0 && <div style={{ padding: '40px 0', color: 'var(--ink-500)', textAlign: 'center', fontSize: '0.85rem', fontWeight: 600 }}>تراکنشی وجود ندارد</div>}
        {txList.map((tx: any) => (
          <div key={tx.id} className="tx-row">
            <div className="tx-icon" style={{ background: tx.type === 'credit' ? 'rgba(74,124,89,0.15)' : 'var(--cream-100)' }}>
              {tx.type === 'credit' ? '↓' : '↑'}
            </div>
            <div className="tx-info">
              <div className="tx-desc">{tx.description}</div>
              <div className="tx-date">{tx.createdAt ? formatJalaliFull(tx.createdAt) : ''}</div>
            </div>
            <div className={`tx-amount ${tx.type === 'credit' ? 'credit' : 'debit'}`}>
              {tx.type === 'credit' ? '+' : '−'}{formatToman(tx.amount)}
            </div>
          </div>
        ))}
      </div>
      <style>{`
        .hdr { display: flex; align-items: center; padding: 8px 20px 12px; border-bottom: 1px solid var(--cream-200); gap: 8px; }
        .back { font-size: 1.8rem; font-weight: 600; color: var(--accent-600); cursor: pointer; line-height: 1; }
        .hdr-title { font-size: 1rem; font-weight: 800; color: var(--ink-900); flex: 1; }
        .card-accent { background: rgba(200,134,46,0.04); border: 1px solid var(--accent-600); border-radius: 8px; padding: 16px; }
        .text-xs { font-size: 0.72rem; color: var(--ink-500); }
        .btn-sm-mustard { padding: 8px 16px; background: var(--accent-600); color: var(--cream-50); border: none; border-radius: 6px; font-size: 0.78rem; font-weight: 700; cursor: pointer; font-family: 'Vazirmatn', sans-serif; }
        .chips { display: flex; gap: 8px; overflow-x: auto; }
        .chip { padding: 6px 14px; background: var(--cream-100); border: 1px solid var(--cream-300); border-radius: 999px; font-size: 0.78rem; font-weight: 600; color: var(--ink-500); cursor: pointer; white-space: nowrap; }
        .chip.active { background: var(--accent-600); color: var(--cream-50); border-color: var(--accent-600); }
        .tx-row { display: flex; align-items: center; padding: 12px 0; border-bottom: 1px solid var(--cream-200); gap: 12px; }
        .tx-icon { width: 38px; height: 38px; border-radius: 50%; display: flex; align-items: center; justify-content: center; flex-shrink: 0; font-size: 1.1rem; }
        .tx-info { flex: 1; }
        .tx-desc { font-size: 0.82rem; font-weight: 700; color: var(--ink-900); }
        .tx-date { font-size: 0.66rem; color: var(--ink-500); margin-top: 2px; }
        .tx-amount { font-size: 0.85rem; font-weight: 700; font-variant-numeric: tabular-nums; }
        .tx-amount.credit { color: var(--success); }
        .tx-amount.debit { color: var(--ink-900); }
      `}</style>
    </>
  );
}
