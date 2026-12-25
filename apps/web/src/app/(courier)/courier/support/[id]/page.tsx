'use client';

import { use, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SkyField } from '@/components/ui/sky-field';
import { Avatar } from '@/components/ui/avatar';
import { StickyAction } from '@/components/ui/sticky-action';
import { IconButton } from '@/components/ui/button';
import { Textarea } from '@/components/ui/field';
import { StatusBadge } from '@/components/ui/status-badge';
import { SendIcon } from '@/components/icons/v2';
import { DateText } from '@/components/ui/date-text';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { SkeletonList } from '@/components/ui/skeleton';
import { StepNotice } from '@/components/courier/CourierRegisterShell';
import { apiFetch, errorMessage, isApiError } from '@/lib/http/api';
import { cn } from '@/lib/utils';
import styles from './ticket.module.css';

type Message = { id: string; role: string; message: string; createdAt: string };
type TicketRow = { id: string; subject: string; status: string; createdAt: string };

const MAX = 2000;

export default function CourierTicket({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [sendError, setSendError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  const ticketsQ = useQuery({ queryKey: ['tickets'], queryFn: () => apiFetch<TicketRow[]>('/api/tickets') });
  const ticket = ticketsQ.data?.find((t) => t.id === id);

  const messagesQ = useQuery({
    queryKey: ['ticket-messages', id],
    queryFn: () => apiFetch<Message[]>(`/api/tickets/${id}/messages`),
    // Only while the page is in front; the answer usually takes minutes, not seconds.
    refetchInterval: 20_000,
    refetchIntervalInBackground: false,
  });

  const send = useMutation({
    mutationFn: (body: string) => apiFetch(`/api/tickets/${id}/messages`, { json: { message: body } }),
    onSuccess: async () => {
      setText('');
      setSendError('');
      await qc.invalidateQueries({ queryKey: ['ticket-messages', id] });
      await qc.invalidateQueries({ queryKey: ['tickets'] });
    },
    onError: (e) => setSendError(errorMessage(e)),
  });

  const messages = messagesQ.data ?? [];
  const closed = ticket?.status === 'closed' || (isApiError(send.error) && send.error.status === 409);
  const trimmed = text.trim();

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  const notFound = isApiError(messagesQ.error) && messagesQ.error.status === 404;

  return (
    <>
      <SkyField
        barTitle="پشتیبانی بارو"
        barSubtitle={ticket?.subject ?? undefined}
        backHref="/courier/support"
        height={68}
        leading={<Avatar name="پشتیبانی بارو" size={44} tone="white" />}
        actions={ticket ? <StatusBadge kind="ticket" status={ticket.status} /> : undefined}
      />
      {notFound ? (
        <ErrorState title="این تیکت پیدا نشد" description="ممکن است به حساب دیگری تعلق داشته باشد." action={null} />
      ) : messagesQ.isPending ? (
        <div className={styles.pad}>
          <SkeletonList rows={3} />
        </div>
      ) : messagesQ.error ? (
        <ErrorState error={messagesQ.error} onRetry={() => void messagesQ.refetch()} />
      ) : (
        <div className={styles.wrap}>
          <div className={styles.thread} aria-live="polite">
            {messages.length === 0 ? (
              <EmptyState compact title="هنوز پیامی نیست" description="پیام خود را بنویسید تا پشتیبانی پاسخ دهد." />
            ) : (
              messages.map((m) => {
                const fromSupport = m.role === 'admin';
                return (
                  <article key={m.id} className={cn('ui-msg', !fromSupport && 'is-mine')}>
                    {m.message}
                    <small>
                      {fromSupport ? 'پشتیبانی بارو' : 'شما'} · <DateText value={m.createdAt} mode="datetime" />
                    </small>
                  </article>
                );
              })
            )}
            <div ref={endRef} />
          </div>

          {closed ? (
            <div className={styles.closed}>
              <StepNotice tone="info">این تیکت بسته شده است. برای موضوع تازه، یک تیکت جدید باز کنید.</StepNotice>
            </div>
          ) : (
            <StickyAction>
            <form
              className={styles.composer}
              onSubmit={(e) => {
                e.preventDefault();
                if (!trimmed || trimmed.length > MAX || send.isPending) return;
                send.mutate(trimmed);
              }}
            >
              {sendError ? <StepNotice>{sendError}</StepNotice> : null}
              <Textarea
                rows={2}
                value={text}
                maxLength={MAX}
                placeholder="پیام خود را بنویسید"
                aria-label="پیام"
                onChange={(e) => setText(e.target.value)}
              />
              <IconButton type="submit" variant="ink" label="ارسال پیام" disabled={!trimmed || send.isPending} aria-busy={send.isPending || undefined}>
                <SendIcon size={25} />
              </IconButton>
            </form>
            </StickyAction>
          )}
        </div>
      )}
    </>
  );
}
