'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/components/ui/page-header';
import { ListRow, Surface } from '@/components/ui/surface';
import { BellIcon } from '@/components/icons/v2';
import { DateText } from '@/components/ui/date-text';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { SkeletonList } from '@/components/ui/skeleton';
import { PushSettingRow } from '@/components/pwa/PushSettingRow';
import { apiFetch } from '@/lib/http/api';
import { useRouter } from '@/lib/motion/navigation';
import styles from './notifications.module.css';

type Notice = {
  id: string;
  category: string;
  title: string;
  message: string;
  createdAt: string;
  isRead: boolean;
  url: string | null;
};

const NOTIFICATIONS_KEY = ['notifications'] as const;

export default function CourierNotifications() {
  const router = useRouter();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: NOTIFICATIONS_KEY, queryFn: () => apiFetch<Notice[]>('/api/notifications') });
  const items = q.data;

  const markRead = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/notifications/${id}/read`, { method: 'POST' }),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: NOTIFICATIONS_KEY });
      const before = qc.getQueryData<Notice[]>(NOTIFICATIONS_KEY);
      qc.setQueryData<Notice[]>(NOTIFICATIONS_KEY, (list) => list?.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
      return { before };
    },
    onError: (_e, _id, ctx) => {
      if (ctx?.before) qc.setQueryData(NOTIFICATIONS_KEY, ctx.before);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['notifications-unread'] });
    },
  });

  // Rows open the link the server gave (never one we build) and are marked read.
  const open = (n: Notice) => {
    if (!n.isRead) markRead.mutate(n.id);
    if (n.url && n.url.startsWith('/')) router.push(n.url);
  };

  return (
    <>
      <PageHeader title="اعلان‌ها" backHref="/courier/settings" />
      <div className={`${styles.body} ui-stagger`}>
        <Surface padded>
          <PushSettingRow />
        </Surface>

        {q.isPending ? (
          <SkeletonList rows={4} />
        ) : q.error ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : !items?.length ? (
          <EmptyState title="اعلانی ندارید" description="وقتی وضعیت سفارش یا حساب شما تغییر کند، اینجا نشان داده می‌شود." compact />
        ) : (
          <ul className={styles.list}>
            {items.map((n) => (
              <li key={n.id}>
                <ListRow
                  wrap
                  onClick={() => open(n)}
                  icon={<BellIcon size={23} />}
                  iconTone={n.isRead ? 'tint' : 'sky'}
                  title={
                    <>
                      {n.title}
                      {!n.isRead ? <span className="sr-only"> خوانده نشده</span> : null}
                    </>
                  }
                  subtitle={
                    <>
                      {n.message}
                      <small className={styles.time}>
                        <DateText value={n.createdAt} mode="datetime" />
                      </small>
                    </>
                  }
                  trailing={!n.isRead ? <span className={styles.dot} aria-hidden="true" /> : undefined}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
