'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatJalaliPretty, toPersianDigits } from '@barrow/types';
import { AdminEmpty, AdminError, AdminPage } from '@/components/admin/AdminPage';
import { TICKET_FA, badgeClass } from '@/lib/admin/labels';

const KIND_FA: Record<string, string> = {
  support: 'پشتیبانی',
  phone_change: 'تغییر شماره',
  payout: 'تسویه سفیر',
  refund: 'بازگشت وجه',
  payment_check: 'بررسی پرداخت',
};

type Row = { id: string; subject: string; userName: string; createdAt: string; messageCount: number; status: string; kind?: string };

export default function Support() {
  const [status, setStatus] = useState('all');
  const { data, isLoading, isError } = useQuery<{ items: Row[] }>({
    queryKey: ['admin-tickets', status],
    queryFn: async () => {
      const res = await fetch(`/api/admin/tickets?status=${encodeURIComponent(status)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'خطا');
      return json;
    },
  });
  const items = data?.items ?? [];

  return (
    <AdminPage num="۱۴" title="تیکت‌ها" desc="گفتگوهای پشتیبانی واقعی کاربران">
      <div className="chips">
        {[['all', 'همه'], ['open', 'باز'], ['answered', 'پاسخ داده شده'], ['closed', 'بسته']].map(([k, l]) => (
          <button key={k} type="button" className={`chip${status === k ? ' active' : ''}`} onClick={() => setStatus(k)}>{l}</button>
        ))}
      </div>
      {isError ? <AdminError text="دریافت تیکت‌ها ناموفق بود." /> : null}
      {isLoading ? <AdminEmpty text="در حال بارگذاری…" /> : items.length === 0 ? <AdminEmpty text="تیکتی نیست." /> : (
        <table className="table">
          <thead><tr><th>موضوع</th><th>نوع</th><th>کاربر</th><th>تاریخ</th><th>پیام‌ها</th><th>وضعیت</th></tr></thead>
          <tbody>
            {items.map((t) => (
              <tr key={t.id}>
                <td><Link href={`/admin/support/${t.id}`}>{t.subject}</Link></td>
                <td>{KIND_FA[t.kind || 'support'] || t.kind}</td>
                <td>{t.userName}</td>
                <td>{formatJalaliPretty(t.createdAt)}</td>
                <td>{toPersianDigits(t.messageCount)}</td>
                <td><span className={`badge ${badgeClass(t.status)}`}>{TICKET_FA[t.status] || t.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </AdminPage>
  );
}
