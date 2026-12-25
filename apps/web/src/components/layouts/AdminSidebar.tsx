'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Logo } from '@/components/admin/legacy/Logo';
import { useMe } from '@/lib/auth/me';

const groups = [
  {
    label: 'اصلی',
    items: [{ href: '/admin', label: 'داشبورد' }],
  },
  {
    label: 'عملیات',
    items: [
      { href: '/admin/orders', label: 'سفارش‌ها' },
      { href: '/admin/map', label: 'نقشه زنده' },
      { href: '/admin/disputes', label: 'اختلاف وزن' },
    ],
  },
  {
    label: 'کاربران',
    items: [
      { href: '/admin/couriers', label: 'سفیران' },
      { href: '/admin/kyc', label: 'درخواست‌های احراز' },
      { href: '/admin/customers', label: 'فرستندگان' },
    ],
  },
  {
    label: 'مالی',
    items: [
      { href: '/admin/pricing', label: 'قیمت‌گذاری' },
      { href: '/admin/commissions', label: 'پورسانت' },
      { href: '/admin/payments', label: 'پرداخت‌ها' },
      { href: '/admin/wallets', label: 'کیف پول‌ها' },
    ],
  },
  {
    label: 'ارتباطات',
    items: [
      { href: '/admin/chats', label: 'چت سفارش‌ها' },
      { href: '/admin/support', label: 'تیکت‌ها' },
      { href: '/admin/notifications', label: 'اعلان‌ها' },
    ],
  },
  {
    label: 'سیستم',
    items: [
      { href: '/admin/terms', label: 'قوانین' },
      { href: '/admin/users', label: 'کاربران سیستم' },
      { href: '/admin/settings', label: 'تنظیمات' },
      { href: '/admin/profile', label: 'پروفایل و خروج' },
    ],
  },
  {
    label: 'پنل‌ها',
    items: [
      { href: '/dashboard', label: 'پنل فرستنده' },
      { href: '/courier', label: 'پنل سفیر' },
    ],
  },
];

export function AdminSidebar() {
  const path = usePathname();
  const { data: me } = useMe();
  const [open, setOpen] = useState(false);
  const [pendingKyc, setPendingKyc] = useState<number | null>(null);
  useEffect(() => {
    const onCount = (e: Event) => setPendingKyc((e as CustomEvent<number>).detail);
    window.addEventListener('kyc-pending-count', onCount);
    return () => window.removeEventListener('kyc-pending-count', onCount);
  }, []);
  return (
    <>
      <button type="button" className="admin-menu-toggle" aria-label="باز کردن منوی مدیریت" aria-expanded={open} onClick={() => setOpen(true)}>
        <span />
        <span />
        <span />
      </button>
      {open ? <button type="button" className="admin-menu-scrim" aria-label="بستن منوی مدیریت" onClick={() => setOpen(false)} /> : null}
      <aside className={`admin-sidebar${open ? ' is-open' : ''}`} style={{ width: 256, background: 'var(--ink-900)', color: 'var(--cream-200)', position: 'fixed', top: 0, right: 0, bottom: 0, zIndex: 100, display: 'flex', flexDirection: 'column', padding: '20px 0', overflowY: 'auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 24px 24px', borderBottom: '1px solid var(--ink-700)', marginBottom: 16 }}>
        <Logo size={56} variant="white" />
        <span style={{ fontSize: '1.3rem', fontWeight: 900, color: 'var(--accent-500)' }}>بارو</span>
      </div>
      {groups.map((g) => (
        <div key={g.label} style={{ padding: '8px 16px' }}>
          <div style={{ fontSize: '0.62rem', fontWeight: 700, color: 'var(--ink-300)', letterSpacing: '0.1em', padding: '8px 8px 6px', textTransform: 'uppercase' }}>{g.label}</div>
          {g.items.map((item) => {
            const active = item.href === '/admin' ? path === '/admin' : path.startsWith(item.href);
            return (
              <Link key={item.href} href={item.href} onClick={() => setOpen(false)} style={{
                display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px',
                color: active ? 'var(--cream-50)' : 'var(--cream-200)',
                fontSize: '0.84rem', fontWeight: active ? 700 : 600, borderRadius: 8,
                cursor: 'pointer', marginBottom: 2, textDecoration: 'none',
                background: active ? 'var(--accent-600)' : 'transparent',
              }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  {item.href.includes('dashboard') || item.href === '/admin' ? <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></>
                  : item.href.includes('orders') ? <><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></>
                  : item.href.includes('map') ? <><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="22" y2="12"/></>
                  : item.href.includes('disputes') ? <><path d="M6 2l12 20"/><path d="M18 2L6 22"/></>
                  : item.href.includes('couriers') ? <><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></>
                  : item.href.includes('kyc') ? <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></>
                  : item.href.includes('customers') ? <><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></>
                  : item.href.includes('pricing') ? <><line x1="4" y1="20" x2="16" y2="20"/><rect x="6" y="12" width="3" height="8" rx="1"/><rect x="10" y="8" width="3" height="12" rx="1"/><rect x="14" y="4" width="3" height="16" rx="1"/></>
                  : item.href.includes('commissions') ? <><line x1="12" y1="2" x2="12" y2="22"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></>
                  : item.href.includes('payments') ? <><rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="3"/></>
                  : item.href.includes('wallets') ? <><path d="M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8z"/><path d="M14 11h6v4h-6a2 2 0 0 1 0-4z"/></>
                  : item.href.includes('chats') ? <><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></>
                  : item.href.includes('support') ? <><path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-4 4v-4H6a2 2 0 0 1-2-2V6z"/></>
                  : item.href.includes('notifications') ? <><path d="M12 3a6 6 0 0 1 6 6c0 4 2 6 2 6H4s2-2 2-6a6 6 0 0 1 6-6z"/><path d="M10 19a2 2 0 0 0 4 0"/></>
                  : item.href.includes('terms') ? <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></>
                  : item.href.includes('users') ? <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/></>
                  : item.href.includes('settings') ? <><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></>
                  : item.href.includes('profile') ? <><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></>
                  : <circle cx="12" cy="12" r="10"/>
                }
                </svg>
                <span>{item.label}</span>
                {item.href === '/admin/kyc' && pendingKyc !== null && pendingKyc > 0 ? (
                  <span className="kyc-badge">{pendingKyc.toLocaleString('fa-IR')}</span>
                ) : null}
              </Link>
            );
          })}
        </div>
      ))}
      <div style={{ marginTop: 'auto', padding: '16px 24px', borderTop: '1px solid var(--ink-700)', display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--accent-600)', color: 'var(--cream-50)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.85rem' }}>{(me?.fullName || me?.phone || 'ا').trim().slice(0, 1)}</div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--cream-50)' }}>{me?.fullName || me?.phone || 'ادمین'}</div>
          <div style={{ fontSize: '0.65rem', color: 'var(--ink-300)' }}>ادمین</div>
        </div>
      </div>
        <style>{`
          @keyframes kycBadgePulse { 0%,100% { box-shadow: 0 0 0 0 rgba(255,255,255,.35);} 50% { box-shadow: 0 0 0 5px rgba(255,255,255,0);} }
          .kyc-badge { margin-inline-start: auto; background: var(--danger); color: var(--cream-50);
            font-size: .66rem; font-weight: 800; min-width: 20px; height: 20px; border-radius: 999px;
            display: inline-flex; align-items: center; justify-content: center; padding: 0 6px;
            animation: kycBadgePulse 2s infinite; }
        `}</style>
      </aside>
    </>
  );
}
export default AdminSidebar;
