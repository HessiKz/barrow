'use client';
import { useQuery } from '@tanstack/react-query';
import { formatJalaliFull } from '@barrow/types';
import Link from 'next/link';

export default function NotificationsPage() {
  const { data } = useQuery({ queryKey: ['notifications'], queryFn: async () => (await fetch('/api/notifications')).json() });
  const items = Array.isArray(data) ? data : [];

  return (
    <div style={{ fontFamily: 'Vazirmatn, sans-serif' }}>
      <div style={{ display: 'flex', alignItems: 'center', padding: '8px 20px 12px', borderBottom: '1px solid var(--cream-200)', gap: 8 }}>
        <span style={{ cursor: 'pointer', fontSize: '1.8rem', fontWeight: 600, color: 'var(--accent-600)', lineHeight: 1 }} onClick={() => window.history.back()}>‹</span>
        <span style={{ flex: 1, fontSize: '1rem', fontWeight: 800, color: 'var(--ink-900)' }}>اعلان‌ها</span>
        <button style={{ background: 'none', border: 'none', color: 'var(--accent-600)', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer', fontFamily: 'Vazirmatn' }}>خوانده‌شدن همه</button>
      </div>
      <div style={{ display: 'flex', gap: 8, padding: '12px 20px', overflowX: 'auto' }}>
        {['همه', 'عملیاتی', 'تبلیغاتی'].map((c, i) => (
          <span key={c} style={{ padding: '6px 14px', background: i === 0 ? 'var(--accent-600)' : 'var(--cream-100)', border: i === 0 ? 'none' : '1px solid var(--cream-300)', color: i === 0 ? 'var(--cream-50)' : 'var(--ink-500)', borderRadius: 999, fontSize: '0.78rem', fontWeight: 600, whiteSpace: 'nowrap', cursor: 'pointer' }}>{c}</span>
        ))}
      </div>
      {items.length === 0 && <div style={{ padding: '36px 20px', textAlign: 'center', color: 'var(--ink-500)' }}>اعلان جدیدی ندارید.</div>}
      {items.map((n: any, i: number) => (
        <div key={n.id || i} style={{ padding: '14px 20px', borderBottom: '1px solid var(--cream-200)', display: 'flex', gap: 12, background: n.isRead ? 'transparent' : 'rgba(200,134,46,0.04)' }}>
          <div style={{ width: 8, height: 8, borderRadius: '50%', background: n.isRead ? 'var(--cream-300)' : 'var(--accent-600)', marginTop: 6, flexShrink: 0 }} />
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4 }}>
              <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 6, fontSize: '0.65rem', fontWeight: 700, background: n.category === 'promotional' ? 'var(--cream-200)' : 'var(--accent-600)', color: n.category === 'promotional' ? 'var(--ink-500)' : 'var(--cream-50)' }}>{n.category === 'promotional' ? 'تبلیغاتی' : 'عملیاتی'}</span>
              <span style={{ fontSize: '0.66rem', color: 'var(--ink-500)' }}>{n.createdAt ? formatJalaliFull(n.createdAt) : ''}</span>
            </div>
            <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--ink-900)' }}>{n.title}</div>
            <div style={{ fontSize: '0.76rem', color: 'var(--ink-700)', marginTop: 2, lineHeight: 1.5 }}>{n.message}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
