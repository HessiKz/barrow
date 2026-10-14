'use client';

import Link from 'next/link';
import { useRouter } from '@/lib/motion/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AppHeader } from '@/components/snapp/AppHeader';
import { toPersianDigits } from '@barrow/types';
import { PasswordCard } from '@/components/auth/PasswordCard';
import { AdminPanelButton } from '@/components/layouts/AdminPanelButton';
import { ProfilePhotoButton } from '@/components/account/ProfilePhotoButton';
import { logoutAndRefresh } from '@/lib/auth/session-sync';
import { ReferralCard } from '@/components/account/ReferralCard';

export default function SettingsPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { data: user } = useQuery({
    queryKey: ['auth-me'],
    queryFn: async () => (await fetch('/api/auth/me')).json(),
  });

  const handleLogout = async () => {
    await logoutAndRefresh(qc);
    router.replace('/dashboard');
  };

  return (
    <>
      <AppHeader title="حساب کاربری" brand={false} />
      <div className="bx-page bx-stagger">
        <AdminPanelButton variant="row" />
        <div className="bx-panel" style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 16 }}>
          <ProfilePhotoButton hasPhoto={!!user?.hasAvatar || !!user?.avatarUrl} name={user?.fullName || user?.phone} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 900, color: 'var(--ink-900)' }}>{user?.fullName || 'کاربر بارو'}</div>
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-500)', marginTop: 2, direction: 'ltr', textAlign: 'right' }}>
              {user?.phone ? toPersianDigits(user.phone) : '—'}
            </div>
          </div>
        </div>

        <PasswordCard hasPassword={!!user?.hasPassword} />
        <ReferralCard />

        <div className="bx-list">
          <Link href="/customer/settings/phone" className="bx-row">
            <div className="bx-row-body"><div className="bx-row-title">تغییر شماره موبایل</div></div>
            <span style={{ color: 'var(--ink-300)', fontSize: '1.2rem' }}>‹</span>
          </Link>
          <Link href="/customer/support" className="bx-row">
            <div className="bx-row-body"><div className="bx-row-title">پشتیبانی</div></div>
            <span style={{ color: 'var(--ink-300)', fontSize: '1.2rem' }}>‹</span>
          </Link>
          <Link href="/customer/terms" className="bx-row">
            <div className="bx-row-body"><div className="bx-row-title">قوانین و شرایط</div></div>
            <span style={{ color: 'var(--ink-300)', fontSize: '1.2rem' }}>‹</span>
          </Link>
          <Link href="/customer/notifications" className="bx-row">
            <div className="bx-row-body"><div className="bx-row-title">اعلان‌ها</div></div>
            <span style={{ color: 'var(--ink-300)', fontSize: '1.2rem' }}>‹</span>
          </Link>
          <button type="button" className="bx-row" onClick={handleLogout} style={{ width: '100%', cursor: 'pointer', fontFamily: 'inherit' }}>
            <div className="bx-row-body"><div className="bx-row-title" style={{ color: 'var(--danger)' }}>خروج از حساب</div></div>
          </button>
        </div>
      </div>
    </>
  );
}
