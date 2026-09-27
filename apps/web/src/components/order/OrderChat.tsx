'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { toPersianDigits } from '@barrow/types';
import { telHref } from '@/lib/orders/contact';

gsap.registerPlugin(useGSAP);

export type ChatMsg = {
  id: string;
  senderRole: string;
  message: string;
  createdAt: string;
  mine?: boolean;
  pending?: boolean;
};

function roleLabel(role: string, mine: boolean) {
  if (mine) return 'شما';
  if (role === 'courier') return 'سفیر';
  if (role === 'admin') return 'پشتیبانی';
  return 'فرستنده';
}

function timeLabel(iso?: string) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return toPersianDigits(
    d.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }),
  );
}

export function OrderContactBar({
  callLabel,
  chatLabel,
  phone,
  orderId,
  disabled,
  chatTitle,
  chatPeer,
  chatPhoto,
  canChat = true,
}: {
  callLabel: string;
  chatLabel: string;
  phone?: string;
  orderId: string;
  disabled?: boolean;
  chatTitle?: string;
  chatPeer?: string;
  chatPhoto?: string;
  canChat?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const href = telHref(phone);

  return (
    <>
      <div className="bx-contact-bar">
        {href && !disabled ? (
          <a href={href} className="bx-contact-call">
            <PhoneGlyph />
            <span>{callLabel}</span>
          </a>
        ) : (
          <button type="button" className="bx-contact-call" disabled>
            <PhoneGlyph />
            <span>{callLabel}</span>
          </button>
        )}
        <button
          type="button"
          className="bx-contact-chat"
          disabled={disabled || !canChat}
          onClick={() => setOpen(true)}
        >
          <ChatGlyph />
          <span>{chatLabel}</span>
        </button>
      </div>
      <OrderChatPopup
        orderId={orderId}
        open={open}
        onClose={() => setOpen(false)}
        title={chatTitle || 'گفتگو'}
        peer={chatPeer || 'طرف مقابل'}
        photo={chatPhoto}
      />
    </>
  );
}

export function OrderChatPopup({
  orderId,
  open,
  onClose,
  title,
  peer,
  photo,
}: {
  orderId: string;
  open: boolean;
  onClose: () => void;
  title: string;
  peer: string;
  photo?: string;
}) {
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [mounted, setMounted] = useState(open);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const titleId = useId();

  const { data: messages = [], isError, error, isFetching } = useQuery({
    queryKey: ['order-messages', orderId],
    enabled: open,
    refetchInterval: open ? 2500 : false,
    queryFn: async () => {
      const r = await fetch(`/api/orders/${orderId}/messages`);
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((body as { error?: string }).error || 'بارگذاری چت ناموفق بود');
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
    onMutate: async (message) => {
      await qc.cancelQueries({ queryKey: ['order-messages', orderId] });
      const prev = qc.getQueryData<ChatMsg[]>(['order-messages', orderId]) ?? [];
      const optimistic: ChatMsg = {
        id: `tmp-${Date.now()}`,
        senderRole: 'me',
        message,
        createdAt: new Date().toISOString(),
        mine: true,
        pending: true,
      };
      qc.setQueryData<ChatMsg[]>(['order-messages', orderId], [...prev, optimistic]);
      return { prev };
    },
    onError: (_err, msg, ctx) => {
      if (ctx?.prev) qc.setQueryData(['order-messages', orderId], ctx.prev);
      setText(msg);
    },
    onSuccess: (msg) => {
      qc.setQueryData<ChatMsg[]>(['order-messages', orderId], (cur = []) => {
        const withoutTmp = cur.filter((m) => !m.id.startsWith('tmp-'));
        if (withoutTmp.some((m) => m.id === msg.id)) return withoutTmp;
        return [...withoutTmp, { ...msg, mine: true }];
      });
    },
  });

  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    if (!mounted) return;
    const t = window.setTimeout(() => setMounted(false), 280);
    return () => window.clearTimeout(t);
  }, [open, mounted]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focus = window.setTimeout(() => inputRef.current?.focus(), 280);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      window.clearTimeout(focus);
    };
  }, [open, onClose]);

  useGSAP(
    () => {
      if (!mounted || !rootRef.current) return;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const card = rootRef.current.querySelector('.bx-chatpop-card');
      const backdrop = rootRef.current.querySelector('.bx-chatpop-backdrop');
      if (open) {
        if (reduce) {
          gsap.set([backdrop, card], { opacity: 1, y: 0, scale: 1 });
          return;
        }
        const head = rootRef.current.querySelector('.bx-chatpop-head');
        const compose = rootRef.current.querySelector('.bx-chatpop-compose');
        const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
        tl.fromTo(backdrop, { opacity: 0 }, { opacity: 1, duration: 0.22 }, 0)
          .fromTo(card, { opacity: 0, y: 36, scale: 0.94 }, { opacity: 1, y: 0, scale: 1, duration: 0.42 }, 0.04)
          .fromTo(head, { opacity: 0, y: -8 }, { opacity: 1, y: 0, duration: 0.24 }, 0.16)
          .fromTo(compose, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.24 }, 0.2);
      } else if (card) {
        if (reduce) return;
        gsap.to(backdrop, { opacity: 0, duration: 0.18, ease: 'power2.in' });
        gsap.to(card, { opacity: 0, y: 18, scale: 0.96, duration: 0.2, ease: 'power2.in' });
      }
    },
    { scope: rootRef, dependencies: [open, mounted] },
  );

  useGSAP(
    () => {
      if (!open || !listRef.current) return;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduce) return;
      const fresh = listRef.current.querySelectorAll('.bx-chatpop-bubble:not(.is-shown)');
      if (!fresh.length) return;
      gsap.fromTo(
        fresh,
        { opacity: 0, y: 10, scale: 0.96 },
        { opacity: 1, y: 0, scale: 1, duration: 0.28, stagger: 0.04, ease: 'power2.out' },
      );
      fresh.forEach((el) => el.classList.add('is-shown'));
    },
    { scope: listRef, dependencies: [messages.length, open] },
  );

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [messages.length, open]);

  const submit = () => {
    const next = text.trim();
    if (!next || send.isPending) return;
    setText('');
    if (inputRef.current) inputRef.current.style.height = '44px';
    send.mutate(next);
  };

  if (!mounted || typeof document === 'undefined') return null;

  return createPortal(
    <div ref={rootRef} className={`bx-chatpop${open ? ' is-open' : ' is-closing'}`} dir="rtl">
      <button type="button" className="bx-chatpop-backdrop" aria-label="بستن گفتگو" onClick={onClose} />
      <div className="bx-chatpop-card" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="bx-chatpop-head">
          <div className="bx-chatpop-peer" aria-hidden="true">
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo} alt="" />
            ) : (
              <ChatGlyph />
            )}
          </div>
          <div className="bx-chatpop-copy">
            <h2 id={titleId}>{title}</h2>
            <p>
              <span className="bx-chatpop-live" aria-hidden="true" />
              گفتگو با {peer}
              {isFetching ? ' · در حال به‌روزرسانی' : ''}
            </p>
          </div>
          <button type="button" className="bx-chatpop-x" onClick={onClose} aria-label="بستن">
            ×
          </button>
        </header>

        <div ref={listRef} className="bx-chatpop-list">
          {isError ? <div className="bx-chatpop-empty is-error">{(error as Error).message}</div> : null}
          {!isError && messages.length === 0 ? (
            <div className="bx-chatpop-empty">
              هنوز پیامی نیست.
              <small>اولین پیام را بفرست؛ اینجا ذخیره می‌شود.</small>
            </div>
          ) : null}
          {messages.map((m) => (
            <div key={m.id} className={`bx-chatpop-bubble${m.mine ? ' is-mine' : ''}${m.pending ? ' is-pending' : ''}`}>
              <div className="bx-chatpop-meta">
                {roleLabel(m.senderRole, Boolean(m.mine))}
                {m.createdAt ? ` · ${timeLabel(m.createdAt)}` : ''}
              </div>
              <div className="bx-chatpop-text">{m.message}</div>
            </div>
          ))}
          {send.isError ? <p className="bx-chatpop-err">{(send.error as Error).message}</p> : null}
          <div ref={endRef} />
        </div>

        <form
          className="bx-chatpop-compose"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <textarea
            ref={inputRef}
            rows={1}
            maxLength={500}
            value={text}
            placeholder="پیام خود را بنویس…"
            onChange={(e) => {
              setText(e.target.value);
              const el = e.currentTarget;
              el.style.height = '44px';
              el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
          />
          <button type="submit" className="bx-chatpop-send" disabled={send.isPending || !text.trim()} aria-label="ارسال">
            <SendGlyph />
          </button>
        </form>
      </div>
    </div>,
    document.body,
  );
}

function PhoneGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />
    </svg>
  );
}

function ChatGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}

function SendGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 2 11 13" />
      <path d="M22 2 15 22 11 13 2 9 22 2z" />
    </svg>
  );
}
