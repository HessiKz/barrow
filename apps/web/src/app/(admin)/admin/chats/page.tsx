'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { formatJalaliPretty, toPersianDigits } from '@barrow/types';
import { AdminEmpty, AdminError, AdminPage } from '@/components/admin/AdminPage';
import { ORDER_STATUS_FA, ROLE_FA, badgeClass } from '@/lib/admin/labels';

type Thread = {
  orderId: string;
  orderNumber: string;
  customerName: string;
  courierName: string;
  lastMessage: string;
  lastRole: string;
  lastAt: string;
  messageCount: number;
  status: string;
};

export default function AdminChats() {
  const { data, isLoading, isError } = useQuery<{ items: Thread[] }>({
    queryKey: ['admin-chats'],
    refetchInterval: 8000,
    queryFn: async () => {
      const res = await fetch('/api/admin/chats');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'خطا');
      return json;
    },
  });
  const items = data?.items ?? [];

  return (
    <AdminPage num="۱۳" title="چت سفارش‌ها" desc="گفتگوی واقعی فرستنده و سفیر، همان‌طور که در دیتابیس ذخیره شده">
      {isError ? <AdminError text="دریافت گفتگوها ناموفق بود." /> : null}
      {isLoading ? <AdminEmpty text="در حال بارگذاری…" /> : items.length === 0 ? (
        <AdminEmpty text="هنوز هیچ پیامی روی سفارشی ثبت نشده." />
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>سفارش</th>
              <th>فرستنده</th>
              <th>سفیر</th>
              <th>آخرین پیام</th>
              <th>پیام‌ها</th>
              <th>وضعیت</th>
            </tr>
          </thead>
          <tbody>
            {items.map((t) => (
              <tr key={t.orderId}>
                <td className="num">
                  <Link href={`/admin/orders/${t.orderId}`}>{toPersianDigits(t.orderNumber)}</Link>
                </td>
                <td>{t.customerName}</td>
                <td>{t.courierName}</td>
                <td>
                  <div style={{ fontWeight: 700, maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {t.lastMessage}
                  </div>
                  <div style={{ fontSize: '.68rem', color: 'var(--ink-500)', marginTop: 4 }}>
                    {ROLE_FA[t.lastRole] || t.lastRole} · {formatJalaliPretty(t.lastAt)}
                  </div>
                </td>
                <td>{toPersianDigits(t.messageCount)}</td>
                <td>
                  <span className={`badge ${badgeClass(t.status)}`}>{ORDER_STATUS_FA[t.status] || t.status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </AdminPage>
  );
}
