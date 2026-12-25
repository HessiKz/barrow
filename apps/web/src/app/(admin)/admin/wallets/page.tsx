'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatJalaliPretty, toPersianDigits } from '@barrow/types';
import { formatToman } from '@/lib/admin/format';
import { AdminEmpty, AdminError, AdminPage } from '@/components/admin/AdminPage';

type Wallet = { userId: string; fullName: string; phone: string; balance: number; txnCount: number; walletId: string };
type Txn = { id: string; type: string; amount: number; description?: string; createdAt: string };

export default function Wallets() {
  const [open, setOpen] = useState<string | null>(null);
  const { data, isLoading, isError } = useQuery<{ items: Wallet[] }>({
    queryKey: ['admin-wallets'],
    queryFn: async () => {
      const res = await fetch('/api/admin/wallets');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'خطا');
      return json;
    },
  });
  const tx = useQuery<{ items: Txn[] }>({
    queryKey: ['admin-wallet-tx', open],
    enabled: !!open,
    queryFn: async () => {
      const res = await fetch(`/api/admin/wallets/${open}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'خطا');
      return json;
    },
  });
  const items = data?.items ?? [];

  return (
    <AdminPage num="۱۳" title="کیف پول‌ها" desc="موجودی واقعی کاربران">
      {isError ? <AdminError text="دریافت کیف پول‌ها ناموفق بود." /> : null}
      {isLoading ? <AdminEmpty text="در حال بارگذاری…" /> : items.length === 0 ? <AdminEmpty text="هنوز کیف پولی ساخته نشده." /> : (
        <table className="table">
          <thead><tr><th>کاربر</th><th>شماره</th><th>موجودی</th><th>تعداد تراکنش</th><th /></tr></thead>
          <tbody>
            {items.map((w) => (
              <tr key={w.walletId}>
                <td>{w.fullName}</td>
                <td>{toPersianDigits(w.phone)}</td>
                <td className="num">{formatToman(w.balance)}</td>
                <td className="num">{toPersianDigits(w.txnCount)}</td>
                <td><button type="button" className="btn btn-sm btn-outline" onClick={() => setOpen(open === w.userId ? null : w.userId)}>{open === w.userId ? 'بستن' : 'جزئیات'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {open ? (
        <div className="card" style={{ marginTop: 20 }}>
          <div className="card-title">تراکنش‌ها</div>
          {tx.isLoading ? <AdminEmpty text="در حال بارگذاری…" /> : (tx.data?.items ?? []).length === 0 ? <AdminEmpty text="تراکنشی نیست." /> : (
            <table className="table">
              <thead><tr><th>نوع</th><th>مبلغ</th><th>شرح</th><th>تاریخ</th></tr></thead>
              <tbody>
                {tx.data!.items.map((t) => (
                  <tr key={t.id}>
                    <td>{t.type === 'credit' ? 'واریز' : 'برداشت'}</td>
                    <td className="num">{formatToman(t.amount)}</td>
                    <td>{t.description || '—'}</td>
                    <td>{formatJalaliPretty(t.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : null}
    </AdminPage>
  );
}
