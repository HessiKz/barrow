'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AppHeader } from '@/components/snapp/AppHeader';
import { formatJalaliFull } from '@barrow/types';

type Item = { id?: string; title: string; message: string; createdAt?: string; isRead?: boolean; category?: string };

export default function NotificationsPage() {
  const [cat, setCat] = useState('all');
  const { data } = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => (await fetch('/api/notifications')).json(),
  });
  const items: Item[] = (Array.isArray(data) ? data : []).filter((n: Item) => cat === 'all' || n.category === cat);

  return (
    <>
      <AppHeader title="اعلان‌ها" backHref="/customer/settings" brand={false} />
      <div className="bx-page">
        <div className="bx-chip-row" style={{ marginBottom: 14 }}>
          {([['all', 'همه'], ['operational', 'عملیاتی'], ['promotional', 'تبلیغاتی']] as const).map(([k, l]) => (
            <button key={k} type="button" className={`bx-chip${cat === k ? ' is-active' : ''}`} onClick={() => setCat(k)}>
              {l}
            </button>
          ))}
        </div>

        {items.length === 0 ? (
          <div className="bx-empty">اعلان جدیدی ندارید</div>
        ) : (
          <div className="bx-list">
            {items.map((n, i) => (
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
