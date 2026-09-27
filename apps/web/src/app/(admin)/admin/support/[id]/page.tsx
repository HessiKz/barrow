'use client';

import { use, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatJalaliPretty } from '@barrow/types';
import { AdminEmpty, AdminError, AdminPage } from '@/components/admin/AdminPage';

type Msg = { id: string; role: string; message: string; createdAt: string; senderName: string };
type Ticket = { id: string; subject: string; status: string; userName: string };

export default function TicketChat({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const { data, isLoading, isError } = useQuery<{ ticket: Ticket; messages: Msg[] }>({
    queryKey: ['admin-ticket', id],
    queryFn: async () => {
      const res = await fetch(`/api/admin/tickets/${id}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'یافت نشد');
      return json;
    },
  });
  const send = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/admin/tickets/${id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'ارسال نشد');
    },
    onSuccess: () => {
      setText('');
      void qc.invalidateQueries({ queryKey: ['admin-ticket', id] });
    },
  });
  const close = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/admin/tickets/${id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'closed' }),
      });
      if (!res.ok) throw new Error('بسته نشد');
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-ticket', id] }),
  });

  return (
    <AdminPage num="۱۵" title="مکالمه تیکت" desc={data?.ticket.subject || '—'}>
      {isLoading ? <AdminEmpty text="در حال بارگذاری…" /> : null}
      {isError ? <AdminError text="این تیکت پیدا نشد." /> : null}
      {data ? (
        <>
          <div className="card" style={{ marginBottom: 20 }}>
            {(data.messages ?? []).length === 0 ? <AdminEmpty text="پیامی نیست." /> : data.messages.map((m) => (
              <div key={m.id} className={`chat-bubble ${m.role === 'admin' ? 'admin' : 'user'}`}>
                {m.role === 'admin' ? <div className="chat-meta" style={{ color: 'color-mix(in srgb, var(--cream-50) 75%, transparent)', marginBottom: 4 }}>{m.senderName} · {formatJalaliPretty(m.createdAt)}</div> : null}
                {m.message}
                {m.role !== 'admin' ? <div className="chat-meta">{m.senderName} · {formatJalaliPretty(m.createdAt)}</div> : null}
              </div>
            ))}
          </div>
          <div className="card">
            <div className="card-title">پاسخ</div>
            <textarea className="input" placeholder="پاسخ خود را بنویسید..." style={{ minHeight: 100 }} value={text} onChange={(e) => setText(e.target.value)} />
            <div className="btn-row" style={{ marginTop: 12 }}>
              <button type="button" className="btn btn-primary" disabled={send.isPending || !text.trim()} onClick={() => send.mutate()}>
                {send.isPending ? 'در حال ارسال…' : 'ارسال پاسخ'}
              </button>
              {data.ticket.status !== 'closed' ? (
                <button type="button" className="btn btn-outline" disabled={close.isPending} onClick={() => close.mutate()}>بستن تیکت</button>
              ) : null}
            </div>
            {send.isError ? <p style={{ color: 'var(--danger)', fontSize: '.8rem' }}>{(send.error as Error).message}</p> : null}
          </div>
        </>
      ) : null}
    </AdminPage>
  );
}
