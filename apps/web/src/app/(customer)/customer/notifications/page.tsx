'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { BellOffIcon, ChevronLeftIcon } from '@/components/icons/v2';
import { SectionHeading } from '@/components/ui/surface';
import { PageHeader } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/status-badge';
import { DateText } from '@/components/ui/date-text';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { SkeletonList } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { apiFetch, errorMessage } from '@/lib/http/api';
import { UNREAD_NOTIFICATIONS_KEY } from '@/components/layouts/NotificationBell';
import { formatDate } from '@/lib/format/date';
import { toPersianDigits } from '@barrow/types';
import styles from './notifications.module.css';

const PAGE_SIZE = 25;
const NOTIFY_KEY = ['notifications-page'] as const;

type Notice = {
  id: string;
  category?: string;
  title: string;
  message: string;
  createdAt: string;
  isRead?: boolean;
  orderId?: string | null;
  ticketId?: string | null;
  /** In-app path to open, as the server gives it. Null for plain notices. */
  url?: string | null;
};

type NoticePage = {
  items: Notice[] | null;
  total: number;
  unread: number;
  page: number;
  pageSize: number;
};

function dayKey(d: Date) {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** Groups newest first under «امروز», «دیروز» or the Jalali date. */
function groupByDay(items: Notice[]) {
  const now = new Date();
  const today = dayKey(now);
  const yesterday = dayKey(new Date(now.getTime() - 86_400_000));
  const groups: Array<{ key: string; label: string; items: Notice[] }> = [];
  const index = new Map<string, number>();
  for (const n of items) {
    const d = new Date(n.createdAt);
    if (Number.isNaN(d.getTime())) continue;
    const key = dayKey(d);
    let at = index.get(key);
    if (at === undefined) {
      at = groups.length;
      index.set(key, at);
      const label = key === today ? 'امروز' : key === yesterday ? 'دیروز' : formatDate(d);
      groups.push({ key, label, items: [] });
    }
    groups[at]!.items.push(n);
  }
  return groups;
}

export default function NotificationsPage() {
  const qc = useQueryClient();
  const list = useInfiniteQuery({
    queryKey: NOTIFY_KEY,
    queryFn: ({ pageParam }) =>
      apiFetch<NoticePage>(`/api/notifications?page=${pageParam}&pageSize=${PAGE_SIZE}`),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * last.pageSize < last.total ? last.page + 1 : undefined),
    staleTime: 30_000,
  });

  const items = useMemo(() => (list.data?.pages ?? []).flatMap((p) => p.items ?? []), [list.data]);
  const unread = list.data?.pages[0]?.unread ?? 0;
  const groups = useMemo(() => groupByDay(items), [items]);

  // Both routes are POST. The list and the shell bell count are refreshed afterwards.
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: NOTIFY_KEY }),
      qc.invalidateQueries({ queryKey: UNREAD_NOTIFICATIONS_KEY }),
    ]);

  const markRead = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ ok: boolean; unread: number }>(`/api/notifications/${id}/read`, { method: 'POST' }),
    onSettled: () => void refresh(),
    onError: (e) => toast.error(errorMessage(e)),
  });

  const markAll = useMutation({
    mutationFn: () => apiFetch<{ updated: number; unread: number }>('/api/notifications/read-all', { method: 'POST' }),
    onSuccess: () => {
      toast.success('همه خوانده شد');
      void refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const open = (n: Notice) => {
    if (!n.isRead) markRead.mutate(n.id);
  };

  return (
    <>
      <PageHeader
        title="اعلان‌ها"
        backHref="/customer/settings"
        actions={
          unread > 0 ? (
            <Button variant="ghost" size="md" loading={markAll.isPending} onClick={() => markAll.mutate()}>
              خواندن همه
            </Button>
          ) : undefined
        }
      />
      <div className={styles.body}>
        {list.isPending ? <SkeletonList rows={4} /> : null}
        {list.isError && !list.data ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : null}
        {list.data && items.length === 0 ? (
          <EmptyState
            icon={<BellOffIcon size={28} />}
            title="اعلانی ندارید"
            description="پیام‌های بارو برای شما اینجا فهرست می‌شوند."
          />
        ) : null}

        {groups.map((g) => (
          <section key={g.key} className={styles.group} aria-label={g.label}>
            <SectionHeading title={g.label} />
            <div className={`${styles.plain} ui-stagger`}>
              {g.items.map((n) => {
                const body = (
                  <>
                    <span className={n.isRead ? styles.readDot : styles.unread} aria-hidden="true" />
                    <span className="ui-row-main">
                      <span className="ui-row-title">
                        {toPersianDigits(n.title)}
                        {n.category === 'promotional' ? (
                          <>
                            {' '}
                            <Badge tone="neutral">تبلیغاتی</Badge>
                          </>
                        ) : null}
                      </span>
                      <span className="ui-row-sub">{toPersianDigits(n.message)}</span>
                      <span className={styles.rowMeta}>
                        {n.isRead ? null : <span className="sr-only">خوانده نشده · </span>}
                        <DateText value={n.createdAt} mode="datetime" />
                      </span>
                    </span>
                    {n.url ? <ChevronLeftIcon className="ui-row-chevron" size={20} /> : null}
                  </>
                );
                if (n.url) {
                  return (
                    <Link
                      key={n.id}
                      href={n.url}
                      className="ui-row is-action"
                      data-read={n.isRead ? 'true' : 'false'}
                      onClick={() => open(n)}
                    >
                      {body}
                    </Link>
                  );
                }
                if (!n.isRead) {
                  return (
                    <button
                      key={n.id}
                      type="button"
                      className="ui-row is-action"
                      data-read="false"
                      onClick={() => open(n)}
                    >
                      {body}
                    </button>
                  );
                }
                return (
                  <div key={n.id} className="ui-row" data-read="true">
                    {body}
                  </div>
                );
              })}
            </div>
          </section>
        ))}

        {list.hasNextPage ? (
          <Button className={styles.more} variant="secondary" block loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
            نمایش اعلان‌های بیشتر
          </Button>
        ) : null}
      </div>
    </>
  );
}
