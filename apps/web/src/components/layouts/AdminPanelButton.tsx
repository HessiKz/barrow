'use client';

import Link from 'next/link';
import { ShieldIcon } from '@/components/icons/NavIcons';
import { useMe } from '@/lib/auth/me';

/** Shortcut into the admin console, shown only to admin sessions. */
export function AdminPanelButton({ variant = 'pill' }: { variant?: 'pill' | 'row' }) {
  const { data: me } = useMe();
  if (!me?.isAdmin) return null;
  if (variant === 'row') {
    return (
      <Link href="/admin" className="bx-admin-row">
        <span className="bx-admin-row-icon">
          <ShieldIcon size={18} />
        </span>
        <span className="bx-admin-row-text">
          <strong>پنل مدیریت</strong>
          <small>ورود به کنسول ادمین بارو</small>
        </span>
        <span className="bx-admin-row-chev" aria-hidden="true">‹</span>
      </Link>
    );
  }
  return (
    <Link href="/admin" className="bx-admin-pill" aria-label="ورود به پنل مدیریت">
      <ShieldIcon />
      <span>پنل ادمین</span>
    </Link>
  );
}

export default AdminPanelButton;
