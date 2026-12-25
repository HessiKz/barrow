'use client';

import { use, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LinkButton } from '@/components/ui/button';
import { IconButton } from '@/components/ui/button';
import { DateText } from '@/components/ui/date-text';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { SkeletonList } from '@/components/ui/skeleton';
import { SkyField } from '@/components/ui/sky-field';
import { Textarea } from '@/components/ui/field';
import { toast } from '@/components/ui/toast';
import { CircleSlashIcon, PhoneIcon, SendIcon } from '@/components/icons/v2';
import { apiFetch, errorMessage, isApiError } from '@/lib/http/api';
import { fromPersianDigits, toPersianDigits } from '@barrow/types';
import {
  SUPPORT_CONTACT_KEY,
  TICKETS_KEY,
  ticketMessagesKey,
  type SupportContact,
  type Ticket,
  type TicketMessage,
} from '@/components/account/support-api';
import styles from './thread.module.css';

const MESSAGE_MAX = 2000;

export default function TicketThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const tickets = useQuery({ queryKey: TICKETS_KEY, queryFn: () => apiFetch<Ticket[]>('/api/tickets'), staleTime: 15_000 });
  const ticket = tickets.data?.find((t) => t.id === id);
  const contact = useQuery({
    queryKey: SUPPORT_CONTACT_KEY,
    queryFn: () => apiFetch<SupportContact>('/api/support'),
    staleTime: 5 * 60_000,
    retry: 1,
  });
  const supportPhone = (contact.data?.phone ?? '').trim();

  const messages = useQuery({
    queryKey: ticketMessagesKey(id),
    queryFn: () => apiFetch<TicketMessage[]>(`/api/tickets/${id}/messages`),
    // Refresh while the page is on screen; React Query pauses it in the background.
    refetchInterval: 15_000,
    // A failed load shows its error and a retry button at once.
    retry: false,
  });
  const items = messages.data ?? [];
  const closed = ticket?.status === 'closed';
  const notFound = isApiError(messages.error) && messages.error.status === 404;
  const failed = messages.isError && !messages.data;

  // Newest message at the bottom, next to the composer.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [items.length, messages.dataUpdatedAt]);

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    const body = text.trim();
    if (!body || closed || sending) return;
    setSending(true);
    try {
      await apiFetch(`/api/tickets/${id}/messages`, { json: { message: body } });
      setText('');
      await Promise.all([
        qc.invalidateQueries({ queryKey: ticketMessagesKey(id) }),
        qc.invalidateQueries({ queryKey: TICKETS_KEY }),
      ]);
    } catch (err) {
      toast.error(errorMessage(err));
      if (isApiError(err) && err.status === 409) {
        await Promise.all([
          qc.invalidateQueries({ queryKey: ticketMessagesKey(id) }),
          qc.invalidateQueries({ queryKey: TICKETS_KEY }),
        ]);
      }
    } finally {
      setSending(false);
    }
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void send();
  };

  // Keep the newest line visible when the on-screen keyboard opens.
  const onFocus = () => {
    window.setTimeout(() => endRef.current?.scrollIntoView({ block: 'end' }), 300);
  };

  return (
    <div className={styles.screen}>
      <SkyField
        height={68}
        className={styles.bar}
        backHref="/customer/support"
        leading={<span className={styles.avatar} aria-hidden="true">ب</span>}
        barTitle={ticket ? toPersianDigits(ticket.subject) : 'تیکت'}
        barSubtitle="پشتیبانی بارو"
        actions={
          supportPhone ? (
            <IconButton label="تماس با پشتیبانی" variant="surface" onClick={() => (window.location.href = `tel:${fromPersianDigits(supportPhone)}`)}>
              <PhoneIcon size={23} />
            </IconButton>
          ) : undefined
        }
        mark={false}
        shared={false}
      />

      <div className={styles.scroll} ref={scrollRef} aria-live="polite">
        <div className={`${styles.inner}${items.length === 0 ? ` ${styles.centered}` : ''}`}>
          {messages.isPending ? <SkeletonList rows={3} /> : null}
          {notFound ? (
            <EmptyState
              title="این تیکت پیدا نشد"
              description="ممکن است حذف شده باشد یا متعلق به حساب دیگری باشد."
              action={<LinkButton href="/customer/support" variant="secondary">بازگشت به پشتیبانی</LinkButton>}
            />
          ) : null}
          {messages.isError && !notFound && !messages.data ? (
            <ErrorState error={messages.error} onRetry={() => void messages.refetch()} />
          ) : null}

          {messages.data && items.length === 0 ? (
            <EmptyState compact title="هنوز پیامی نیست" description="شرح مسئله را بنویسید تا تیم پشتیبانی پاسخ دهد." />
          ) : null}
          {items.map((m, i) => {
            const support = m.role === 'admin';
            return (
              <div key={m.id ?? i} className={`ui-msg${support ? '' : ' is-mine'}`}>
                {toPersianDigits(m.message)}
                <small>
                  {support ? 'پشتیبانی' : 'شما'}
                  {m.createdAt ? ' · ' : ''}
                  {m.createdAt ? <DateText value={m.createdAt} mode="datetime" /> : null}
                </small>
              </div>
            );
          })}
          <div ref={endRef} />
        </div>
      </div>

      {closed ? (
        <p className={styles.closed}>
          <CircleSlashIcon size={20} />
          <span>
            این تیکت بسته شده است. برای موضوع تازه، <Link href="/customer/support/new">تیکت جدید</Link> بسازید.
          </span>
        </p>
      ) : null}
      {!closed && !notFound && !failed ? (
        <form className={styles.composer} onSubmit={send} noValidate>
          <Textarea
            aria-label="متن پیام"
            rows={1}
            maxLength={MESSAGE_MAX}
            placeholder="پیام خود را بنویسید"
            value={text}
            className={styles.field}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKey}
            onFocus={onFocus}
          />
          <IconButton type="submit" label="ارسال پیام" variant="ink" disabled={!text.trim() || sending}>
            <SendIcon size={25} />
          </IconButton>
        </form>
      ) : null}
    </div>
  );
}
