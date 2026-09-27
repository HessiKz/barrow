'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from '@/lib/motion/navigation';
import { useMe } from '@/lib/auth/me';

export function AdminTopbar() {
  const router = useRouter();
  const { data: me } = useMe();
  const [q, setQ] = useState('');
  const initial = (me?.fullName || me?.phone || 'ا').trim().slice(0, 1);

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    const query = q.trim();
    if (!query) return;
    router.push(`/admin/orders?q=${encodeURIComponent(query)}`);
  };

  return (
    <div className="admin-topbar" style={{ background: 'var(--cream-50)', borderBottom: '1px solid var(--cream-300)', padding: '12px 32px', display: 'flex', alignItems: 'center', gap: 16, position: 'sticky', top: 0, zIndex: 50 }}>
      <span style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--ink-900)' }}>پنل مدیریت</span>
      <form className="admin-search" onSubmit={onSearch} style={{ flex: 1, maxWidth: 400, margin: '0 auto', position: 'relative' }}>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="جستجوی سفارش، شماره یا نام..."
          style={{ width: '100%', padding: '8px 36px 8px 14px', background: 'var(--cream-100)', border: '1px solid var(--cream-300)', borderRadius: 8, fontSize: '0.85rem', color: 'var(--ink-900)', outline: 'none', fontFamily: 'Vazirmatn' }}
        />
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--ink-300)" strokeWidth="2" style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)' }}><circle cx="11" cy="11" r="7"/><path d="M21 21l-4-4"/></svg>
      </form>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div title={me?.fullName || me?.phone || ''} style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--accent-600)', color: 'var(--cream-50)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.85rem' }}>
          {initial}
        </div>
      </div>
    </div>
  );
}
