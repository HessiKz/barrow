'use client';

import { useQuery } from '@tanstack/react-query';
import { PlusIcon } from '@/components/icons/v2';
import { PageHeader } from '@/components/ui/page-header';
import { LinkButton } from '@/components/ui/button';
import { ListRow, Surface } from '@/components/ui/surface';
import { StatusBadge } from '@/components/ui/status-badge';
import { DateText } from '@/components/ui/date-text';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { SkeletonList } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/http/api';
import { persianDigits } from '@/lib/courier/jalali';
import styles from './support.module.css';

type Ticket = { id: string; subject: string; status: string; createdAt: string };
type SupportContact = { phone?: string; hours?: string };

export default function CourierSupport() {
  const ticketsQ = useQuery({ queryKey: ['tickets'], queryFn: () => apiFetch<Ticket[]>('/api/tickets') });
  const tickets = ticketsQ.data;
  // Shown only when the team has set a phone or hours; empty values are not displayed.
  const contactQ = useQuery({ queryKey: ['support-contact'], queryFn: () => apiFetch<SupportContact>('/api/support') });
  const phone = contactQ.data?.phone?.trim() ?? '';
  const hours = contactQ.data?.hours?.trim() ?? '';

  return (
    <>
      <PageHeader
        title="پشتیبانی"
        backHref="/courier/settings"
        actions={
          <LinkButton href="/courier/support/new" size="md" variant="secondary" icon={<PlusIcon size={18} />}>
            تیکت جدید
          </LinkButton>
        }
      />
      <div className={`${styles.body} ui-stagger`}>
        <p className={styles.lead}>سؤال یا مشکل خود را با پشتیبانی در میان بگذارید. پاسخ‌ها همین‌جا نشان داده می‌شود.</p>

        {phone || hours ? (
          <Surface padded className={styles.contact}>
            {phone ? (
              <a href={`tel:${phone}`} className={styles.phone}>
                تماس با پشتیبانی: {persianDigits(phone)}
              </a>
            ) : null}
            {hours ? <span className={styles.hours}>ساعت پاسخگویی: {hours}</span> : null}
          </Surface>
        ) : null}

        {ticketsQ.isPending ? (
          <SkeletonList rows={3} />
        ) : ticketsQ.error ? (
          <ErrorState error={ticketsQ.error} onRetry={() => void ticketsQ.refetch()} />
        ) : !tickets?.length ? (
          <EmptyState
            title="تیکتی ندارید"
            description="اگر سؤالی دارید یا مشکلی پیش آمده، یک تیکت باز کنید."
            action={
              <LinkButton href="/courier/support/new" size="lg">
                <PlusIcon size={18} /> ثبت تیکت
              </LinkButton>
            }
          />
        ) : (
          <Surface tone="white" className={styles.surface}>
            {tickets.map((t) => (
              <ListRow
                key={t.id}
                href={`/courier/support/${t.id}`}
                title={t.subject}
                subtitle={<DateText value={t.createdAt} mode="datetime" />}
                trailing={<StatusBadge kind="ticket" status={t.status} />}
              />
            ))}
          </Surface>
        )}
      </div>
    </>
  );
}
