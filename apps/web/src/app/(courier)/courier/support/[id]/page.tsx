'use client';

import { use, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppHeader } from '@/components/snapp/AppHeader';
import { formatJalaliFull } from '@barrow/types';

type Msg = { id?: string; role: string; message: string; createdAt?: string };

export default function CourierTicketChat({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const qc = useQueryClient();
  const [msg, setMsg] = useState('');
  const { data } = useQuery({
    queryKey: ['ticket', id],
    queryFn: async () => (await fetch(`/api/tickets/${id}/messages`)).json(),
  });
  const send = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/tickets/${id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg }),
      });
      if (!res.ok) throw new Error('ارسال نشد');
    },
    onSuccess: () => {
      setMsg('');
      void qc.invalidateQueries({ queryKey: ['ticket', id] });
    },
  });
  const items: Msg[] = Array.isArray(data) ? data : [];

  return (
    <>
      <AppHeader title="تیکت" brand={false} backHref="/courier/support" />
      <div className="bx-page" style={{ paddingBottom: 88 }}>
        {items.map((m, i) => (
          <div key={m.id ?? i} className="bx-panel" style={{ marginBottom: 10, background: m.role === 'admin' ? 'color-mix(in srgb, var(--accent-600) 12%, var(--cream-50))' : undefined }}>
            <div className="bx-row-sub">{m.role === 'admin' ? 'پشتیبانی' : 'شما'} · {m.createdAt ? formatJalaliFull(m.createdAt) : ''}</div>
            <div style={{ marginTop: 6, lineHeight: 1.6 }}>{m.message}</div>
          </div>
        ))}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (msg.trim()) send.mutate();
          }}
        >
          <input className="bx-auth-input" value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="پیام…" />
          <button type="submit" className="bx-btn" style={{ width: '100%', marginTop: 8 }} disabled={send.isPending || !msg.trim()}>
            ارسال
          </button>
        </form>
      </div>
    </>
  );
}
