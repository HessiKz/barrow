'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { AppHeader } from '@/components/snapp/AppHeader';
import { formatJalaliFull, toPersianDigits } from '@barrow/types';

export default function SupportPage() {
  const { data } = useQuery({
    queryKey: ['tickets'],
    queryFn: async () => (await fetch('/api/tickets')).json(),
  });
  const items = Array.isArray(data) ? data : [];

  return (
    <>
      <AppHeader title="پشتیبانی" backHref="/customer/settings" brand={false} />
      <div className="bx-page">
        <div className="bx-panel" style={{ marginBottom: 14 }}>
          <div style={{ fontSize: '0.72rem', color: 'var(--ink-500)', fontWeight: 600 }}>تلفن پشتیبانی</div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, gap: 12 }}>
            <div style={{ fontWeight: 900, fontSize: '1.1rem', direction: 'ltr' }}>{toPersianDigits('021-91005555')}</div>
            <a href="tel:02191005555" className="bx-btn bx-btn-ghost" style={{ width: 'auto', minHeight: 40, padding: '8px 14px', fontSize: '0.8rem' }}>
              تماس
            </a>
          </div>
        </div>

        <div className="bx-section-title">
          <span>تیکت‌های من</span>
        </div>
        <Link href="/customer/support/new" className="bx-btn bx-btn-ghost" style={{ marginBottom: 12 }}>
          + تیکت جدید
        </Link>

        {items.length === 0 ? (
          <div className="bx-empty">تیکتی ندارید</div>
        ) : (
          <div className="bx-list">
            {items.map((t: any) => (
              <Link key={t.id} href={`/customer/support/${t.id}`} className="bx-row">
                <div className="bx-row-body">
                  <div className="bx-row-title">{t.subject}</div>
                  <div className="bx-row-sub">{t.createdAt ? formatJalaliFull(t.createdAt) : ''}</div>
                </div>
                <span className={`bx-badge ${t.status === 'answered' ? 'bx-badge-ok' : t.status === 'closed' ? '' : 'bx-badge-live'}`}>
                  {t.status === 'answered' ? 'پاسخ داده‌شد' : t.status === 'closed' ? 'بسته‌شده' : 'باز'}
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
