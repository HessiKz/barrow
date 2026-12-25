'use client';

import { ShieldIcon } from '@/components/icons/v2';
import { LinkButton } from '@/components/ui/button';
import { ListRow } from '@/components/ui/surface';
import { useMe } from '@/lib/auth/me';

/** Shortcut into the admin console, shown only to admin sessions. */
export function AdminPanelButton({ variant = 'pill' }: { variant?: 'pill' | 'row' }) {
  const { data: me } = useMe();
  if (!me?.isAdmin) return null;
  if (variant === 'row') {
    return <ListRow icon={<ShieldIcon size={23} />} title="پنل مدیریت" href="/admin" />;
  }
  return (
    <LinkButton href="/admin" variant="ghost" size="sm" icon={<ShieldIcon size={18} />} aria-label="ورود به پنل مدیریت">
      پنل ادمین
    </LinkButton>
  );
}

export default AdminPanelButton;
