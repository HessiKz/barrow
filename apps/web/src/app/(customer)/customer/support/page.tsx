'use client';

import { useQuery } from '@tanstack/react-query';
import { LinkButton } from '@/components/ui/button';
import { DateText } from '@/components/ui/date-text';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { ListRow, SectionHeading } from '@/components/ui/surface';
import { StatusBadge } from '@/components/ui/status-badge';
import { SkeletonList } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/ui/page-header';
import { MessagePlusIcon, PhoneIcon, SupportIcon } from '@/components/icons/v2';
import { apiFetch } from '@/lib/http/api';
import { fromPersianDigits, toPersianDigits } from '@barrow/types';
import {
  SUPPORT_CONTACT_KEY,
  TICKETS_KEY,
  type SupportContact,
  type Ticket,
} from '@/components/account/support-api';
import styles from './support.module.css';

export default function SupportPage() {
  const tickets = useQuery({
    queryKey: TICKETS_KEY,
    queryFn: () => apiFetch<Ticket[]>('/api/tickets'),
  });
  // Shown only when an admin has set it. A failed call simply hides the block.
  const contact = useQuery({
    queryKey: SUPPORT_CONTACT_KEY,
    queryFn: () => apiFetch<SupportContact>('/api/support'),
    staleTime: 5 * 60_000,
    retry: 1,
  });
  const items = tickets.data ?? [];
  const phone = (contact.data?.phone ?? '').trim();
  const hours = (contact.data?.hours ?? '').trim();

  return (
    <>
      <PageHeader title="پشتیبانی" backHref="/customer/settings" />
      <div className={styles.body}>
        <LinkButton href="/customer/support/new" size="lg" block icon={<MessagePlusIcon size={24} />}>
          ثبت تیکت جدید
        </LinkButton>

        {phone || hours ? (
          <section className={styles.group} aria-labelledby="support-contact">
            <SectionHeading title="تماس با بارو" />
            <div className={styles.plain}>
              {phone ? (
                <ListRow
                  icon={<PhoneIcon size={23} />}
                  title="تماس تلفنی"
                  trailing={<span className={styles.ltr}>{toPersianDigits(phone)}</span>}
                  href={`tel:${fromPersianDigits(phone)}`}
                  chevron={false}
                />
              ) : null}
              {hours ? (
                <p className={styles.hours}>
                  <span className={styles.hoursLabel}>ساعت پاسخ‌گویی</span>
                  {hours}
                </p>
              ) : null}
            </div>
          </section>
        ) : null}

        <section className={styles.group} aria-labelledby="tickets-title">
          <SectionHeading title="تیکت‌های شما" />
          {tickets.isPending ? <SkeletonList rows={3} /> : null}
          {tickets.isError && !tickets.data ? (
            <ErrorState error={tickets.error} onRetry={() => void tickets.refetch()} />
          ) : null}
          {tickets.data && items.length === 0 ? (
            <EmptyState
              compact
              icon={<SupportIcon size={28} />}
              title="هنوز تیکتی ندارید"
              description="اگر مشکلی در سفارش یا حسابتان دارید، تیکت بسازید. تیم پشتیبانی در همین صفحه پاسخ می‌دهد."
            />
          ) : null}
          {items.length > 0 ? (
            <div className={`${styles.plain} ui-stagger`}>
              {items.map((t) => (
                <ListRow
                  key={t.id}
                  title={toPersianDigits(t.subject)}
                  subtitle={<DateText value={t.createdAt} mode="datetime" />}
                  trailing={<StatusBadge kind="ticket" status={t.status} />}
                  href={`/customer/support/${t.id}`}
                />
              ))}
            </div>
          ) : null}
        </section>
      </div>
    </>
  );
}
