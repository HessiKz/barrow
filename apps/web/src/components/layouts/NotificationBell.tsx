'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { BellIcon } from '@/components/icons/v2';
import { toPersianDigits } from '@barrow/types';
import { useMe } from '@/lib/auth/me';
import { apiFetch } from '@/lib/http/api';
import { cn } from '@/lib/utils';

/**
 * The one unread-count query. Pages that mark notifications read call
 * `queryClient.invalidateQueries({ queryKey: UNREAD_NOTIFICATIONS_KEY })`.
 */
export const UNREAD_NOTIFICATIONS_KEY = ['notifications-unread'] as const;

/** Unread count for the signed-in user. Nothing is requested while `enabled` is false (guests). */
export function useUnreadNotifications(enabled: boolean) {
  return useQuery({
    queryKey: UNREAD_NOTIFICATIONS_KEY,
    queryFn: async () => (await apiFetch<{ unread: number }>('/api/notifications/unread')).unread,
    enabled,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    // Polls every 60 s while the page is visible only.
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });
}

/** Bell with the unread count. Renders nothing for guests. */
export function NotificationBell({ href, className }: { href: string; className?: string }) {
  const me = useMe();
  const signedIn = Boolean(me.data?.id);
  const unread = useUnreadNotifications(signedIn);
  if (!signedIn) return null;

  const count = Math.max(0, Math.floor(unread.data ?? 0));
  const label = count > 0 ? `اعلان‌ها، ${toPersianDigits(count)} خوانده‌نشده` : 'اعلان‌ها';

  return (
    <Link href={href} className={cn('ui-iconbtn ui-iconbtn--ghost ui-bell', className)} aria-label={label}>
      <BellIcon size={27} />
      {count > 0 ? (
        <span className="ui-bell-count" aria-hidden="true">
          {/* Isolated LTR so "۹+" keeps its order inside the RTL page. */}
          <bdi dir="ltr">{count > 9 ? '۹+' : toPersianDigits(count)}</bdi>
        </span>
      ) : null}
    </Link>
  );
}

export default NotificationBell;
