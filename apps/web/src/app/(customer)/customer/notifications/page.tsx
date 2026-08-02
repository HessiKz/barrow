'use client';

import { useQuery } from '@tanstack/react-query';
import { AppHeader } from '@/components/snapp/AppHeader';
import { formatJalaliFull } from '@barrow/types';

export default function NotificationsPage() {
  const { data } = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => (await fetch('/api/notifications')).json(),
  });
  const items = Array.isArray(data) ? data : [];

  return (
    <>
      <AppHeader title="اعلان‌ها" backHref="/dashboard" brand={false} />
      <div className="bx-page">
        <div className="bx-chip-row" style={{ marginBottom: 14 }}>
          <button type="button" className="bx-chip is-active">همه</button>
          <button type="button" className="bx-chip">عملیاتی</button>
          <button type="button" className="bx-chip">تبلیغاتی</button>
        </div>

        {items.length === 0 ? (
          <div className="bx-empty">اعلان جدیدی ندارید</div>
        ) : (
          <div className="bx-list">
            {items.map((n: any, i: number) => (
              <div key={n.id || i} className="bx-row" style={{ opacity: n.isRead ? 0.75 : 1 }}>
                <div
                  className="bx-row-icon"
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: '50%',
                    background: n.isRead ? 'var(--cream-300)' : 'var(--accent-600)',
                    padding: 0,
                  }}
                />
                <div className="bx-row-body">
                  <div className="bx-row-title">{n.title}</div>
                  <div className="bx-row-sub">{n.message}</div>
                  <div className="bx-row-sub" style={{ marginTop: 4 }}>
                    {n.createdAt ? formatJalaliFull(n.createdAt) : ''}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
