'use client';

import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Sheet } from '@/components/shared/Sheet';
import { telHref } from '@/lib/orders/contact';

type ChatMsg = {
  id: string;
  senderRole: string;
  message: string;
  createdAt: string;
  mine?: boolean;
};

export function OrderContactBar({
  callLabel,
  chatLabel,
  phone,
  orderId,
  disabled,
}: {
  callLabel: string;
  chatLabel: string;
  phone?: string;
  orderId: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const href = telHref(phone);

  return (
    <>
      <div className="bx-contact-bar">
        {href && !disabled ? (
          <a href={href} className="bx-btn" style={{ flex: 1, minHeight: 46, fontSize: '0.88rem', textAlign: 'center', textDecoration: 'none' }}>
            {callLabel}
          </a>
        ) : (
          <button type="button" className="bx-btn" style={{ flex: 1, minHeight: 46, fontSize: '0.88rem' }} disabled>
            {callLabel}
          </button>
        )}
        <button
          type="button"
          className="bx-btn bx-btn-ghost"
          style={{ flex: 1, minHeight: 46, fontSize: '0.88rem' }}
          disabled={disabled}
          onClick={() => setOpen(true)}
        >
          {chatLabel}
        </button>
      </div>
      <OrderChatSheet orderId={orderId} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function OrderChatSheet({
  orderId,
  open,
  onClose,
}: {
  orderId: string;
  open: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  const { data: messages = [] } = useQuery({
    queryKey: ['order-messages', orderId],
    enabled: open,
    refetchInterval: open ? 4000 : false,
    queryFn: async () => {
      const r = await fetch(`/api/orders/${orderId}/messages`);
      if (!r.ok) throw new Error('load failed');
      const body = await r.json();
      return (Array.isArray(body) ? body : []) as ChatMsg[];
    },
  });

  const send = useMutation({
    mutationFn: async (message: string) => {
      const r = await fetch(`/api/orders/${orderId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message }),
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((body as { error?: string }).error || 'ارسال نشد');
      return body as ChatMsg;
    },
    onSuccess: () => {
      setText('');
      void qc.invalidateQueries({ queryKey: ['order-messages', orderId] });
    },
  });

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, open]);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="پیام"
      footer={
        <form
          className="bx-chat-compose"
          onSubmit={(e) => {
            e.preventDefault();
            const next = text.trim();
            if (!next || send.isPending) return;
            send.mutate(next);
          }}
        >
          <input
            className="field-input"
            value={text}
            maxLength={500}
            placeholder="پیام خود را بنویسید"
            onChange={(e) => setText(e.target.value)}
          />
          <button type="submit" className="bx-btn" disabled={send.isPending || !text.trim()} style={{ minWidth: 84 }}>
            ارسال
          </button>
        </form>
      }
    >
      <div className="bx-chat-list">
        {messages.length === 0 ? <div className="bx-empty">هنوز پیامی نیست</div> : null}
        {messages.map((m) => (
          <div key={m.id} className={`bx-chat-bubble${m.mine ? ' is-mine' : ''}`}>
            {m.message}
          </div>
        ))}
        {send.isError ? <p className="order-error">{(send.error as Error).message}</p> : null}
        <div ref={endRef} />
      </div>
    </Sheet>
  );
}
