'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toPersianDigits } from '@barrow/types';
import { apiFetch, errorMessage } from '@/lib/http/api';
import { telHref } from '@/lib/orders/contact';
import { useModal } from '@/lib/ui/use-modal';
import { ArrowDownIcon, ArrowRightIcon, CloseIcon, MessageIcon, PhoneIcon, SendIcon } from '@/components/icons/v2';
import styles from './OrderChat.module.css';

export type ChatMsg = {
  id: string;
  senderRole: string;
  message: string;
  createdAt: string;
  mine?: boolean;
  pending?: boolean;
};

/** A message the person sent that the server has not confirmed yet. */
type Outgoing = { tmpId: string; text: string; state: 'sending' | 'failed'; error?: string };

const MAX_LENGTH = 500;
const NEAR_BOTTOM_PX = 72;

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
  return toPersianDigits(d.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }));
}

function prefersReduced() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Call and chat buttons for an order. Props are used by the courier pages too: keep them compatible.
 * `closed` turns chat read-only (the order is cancelled, paid or closed).
 */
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
  closed = false,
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
  closed?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // Home's «گفتگو» link goes to the tracking page with ?chat=1: open the chat there.
  useEffect(() => {
    if (canChat && new URLSearchParams(window.location.search).get('chat') === '1') setOpen(true);
  }, [canChat]);
  const href = telHref(phone);
  const callable = Boolean(href) && !disabled;

  return (
    <>
      <div className={styles.contact}>
        {callable ? (
          <a href={href} className={styles.contactBtn}>
            <PhoneIcon size={22} />
            <span>{callLabel}</span>
          </a>
        ) : (
          <button type="button" className={styles.contactBtn} disabled title="شماره‌ای برای تماس نیست">
            <PhoneIcon size={22} />
            <span>{callLabel}</span>
          </button>
        )}
        <button
          type="button"
          className={styles.contactBtn}
          disabled={disabled || !canChat}
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
        >
          <MessageIcon size={22} />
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
        phone={phone}
        closed={closed}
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
  phone,
  closed = false,
}: {
  orderId: string;
  open: boolean;
  onClose: () => void;
  title: string;
  peer: string;
  photo?: string;
  phone?: string;
  closed?: boolean;
}) {
  const qc = useQueryClient();
  const key = ['order-messages', orderId] as const;
  const [text, setText] = useState('');
  const [outbox, setOutbox] = useState<Outgoing[]>([]);
  const [mounted, setMounted] = useState(false);
  const [shown, setShown] = useState(false);
  const [unseen, setUnseen] = useState(0);
  const cardRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const atBottom = useRef(true);
  const lastCount = useRef(0);

  const { data, isError, error, isFetching, refetch } = useQuery({
    queryKey: key,
    enabled: open,
    refetchInterval: open ? 4000 : false,
    queryFn: () => apiFetch<ChatMsg[]>(`/api/orders/${orderId}/messages`),
  });
  const messages = Array.isArray(data) ? data : [];

  const sendOne = useCallback(
    async (tmpId: string, body: string) => {
      setOutbox((list) => list.map((o) => (o.tmpId === tmpId ? { ...o, state: 'sending', error: undefined } : o)));
      try {
        const saved = await apiFetch<ChatMsg>(`/api/orders/${orderId}/messages`, { json: { message: body } });
        setOutbox((list) => list.filter((o) => o.tmpId !== tmpId));
        qc.setQueryData<ChatMsg[]>(key, (cur) => {
          const list = Array.isArray(cur) ? cur : [];
          return list.some((m) => m.id === saved.id) ? list : [...list, { ...saved, mine: true }];
        });
      } catch (err) {
        setOutbox((list) =>
          list.map((o) => (o.tmpId === tmpId ? { ...o, state: 'failed', error: errorMessage(err) } : o)),
        );
      }
    },
    // key is stable per order
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [orderId, qc],
  );

  const submit = () => {
    const next = text.trim();
    if (!next || closed) return;
    const tmpId = `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setText('');
    setOutbox((list) => [...list, { tmpId, text: next, state: 'sending' }]);
    atBottom.current = true;
    void sendOne(tmpId, next);
  };

  const scrollToBottom = useCallback((smooth: boolean) => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth && !prefersReduced() ? 'smooth' : 'auto' });
    setUnseen(0);
  }, []);

  // Presence: mount, then slide in on the next frame; unmount after the exit.
  useEffect(() => {
    if (open) {
      setMounted(true);
      const frame = window.requestAnimationFrame(() => setShown(true));
      return () => window.cancelAnimationFrame(frame);
    }
    setShown(false);
    const t = window.setTimeout(() => setMounted(false), 260);
    return () => window.clearTimeout(t);
  }, [open]);

  useModal(cardRef, open && mounted, onClose);

  // Keep the compose box above the on-screen keyboard.
  useEffect(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!open || !vv) return;
    const apply = () => {
      const el = cardRef.current;
      if (!el) return;
      el.style.setProperty('--vv-h', `${vv.height}px`);
      el.style.setProperty('--vv-top', `${vv.offsetTop}px`);
      if (atBottom.current) scrollToBottom(false);
    };
    apply();
    vv.addEventListener('resize', apply);
    vv.addEventListener('scroll', apply);
    return () => {
      vv.removeEventListener('resize', apply);
      vv.removeEventListener('scroll', apply);
    };
  }, [open, scrollToBottom]);

  // Open at the newest message.
  useLayoutEffect(() => {
    if (open && shown) {
      atBottom.current = true;
      scrollToBottom(false);
      lastCount.current = messages.length + outbox.length;
      inputRef.current?.focus({ preventScroll: true });
    }
    // Only on open. New messages are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, shown]);

  // New messages: follow the list when the person is at the bottom or sent it; otherwise show a pill.
  useLayoutEffect(() => {
    if (!open) return;
    const count = messages.length + outbox.length;
    const added = count - lastCount.current;
    lastCount.current = count;
    if (added <= 0) return;
    const lastIsMine = outbox.length > 0 || Boolean(messages[messages.length - 1]?.mine);
    if (atBottom.current || lastIsMine) scrollToBottom(true);
    else setUnseen((n) => n + added);
  }, [messages.length, outbox.length, open, scrollToBottom]);

  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
    atBottom.current = near;
    if (near) setUnseen(0);
  };

  if (!mounted || typeof document === 'undefined') return null;

  const count = text.length;

  return createPortal(
    <div className={`${styles.chatRoot}${shown ? ` ${styles.shown}` : ''}`} dir="rtl">
      <button type="button" className={styles.chatScrim} aria-label="بستن گفتگو" tabIndex={-1} onClick={onClose} />
      <div
        ref={cardRef}
        className={styles.chatCard}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
      >
        <header className={styles.chatHead}>
          <div className={styles.peer} aria-hidden="true">
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo} alt="" />
            ) : (
              <MessageIcon size={22} />
            )}
          </div>
          <div className={styles.headCopy}>
            <h2 className={styles.headTitle}>{title}</h2>
            <p className={styles.headSub}>
              <span className={styles.live} aria-hidden="true" />
              گفتگو با {peer}
              {isFetching && !isError ? ' · در حال به‌روزرسانی' : ''}
            </p>
          </div>
          <button type="button" className={styles.back} aria-label="بستن گفتگو" onClick={onClose}>
            <ArrowRightIcon size={24} />
          </button>
          {telHref(phone) ? (
            <a href={telHref(phone)} className={styles.phone} aria-label="تماس">
              <PhoneIcon size={24} />
            </a>
          ) : null}
        </header>

        <div ref={listRef} className={styles.list} onScroll={onScroll} role="log" aria-live="polite" aria-relevant="additions">
          {isError && messages.length === 0 ? (
            <div className={styles.loadError}>
              <span>{errorMessage(error)}</span>
              <button type="button" className={styles.inlineBtn} onClick={() => void refetch()}>
                تلاش دوباره
              </button>
            </div>
          ) : null}
          {!isError && messages.length === 0 && outbox.length === 0 ? (
            <div className={styles.empty}>
              <span>هنوز پیامی نیست.</span>
              <small>{closed ? 'این گفتگو بسته است.' : 'اولین پیام را بفرستید. پیام‌ها در همین سفارش ذخیره می‌شود.'}</small>
            </div>
          ) : null}
          {messages.map((m) => (
            <div key={m.id} className={`${styles.bubble}${m.mine ? ` ${styles.mine}` : ''}`}>
              <div className={styles.bubbleMeta}>
                {roleLabel(m.senderRole, Boolean(m.mine))}
                {m.createdAt ? ` · ${timeLabel(m.createdAt)}` : ''}
              </div>
              <p className={styles.bubbleText}>{m.message}</p>
            </div>
          ))}
          {outbox.map((o) => (
            <div key={o.tmpId} className={`${styles.bubble} ${styles.mine}${o.state === 'failed' ? ` ${styles.failed}` : ''}`}>
              <p className={styles.bubbleText}>{o.text}</p>
              {o.state === 'sending' ? (
                <div className={styles.bubbleState}>در حال ارسال…</div>
              ) : (
                <div className={styles.bubbleState}>
                  <span>{o.error || 'ارسال نشد.'}</span>
                  <button type="button" className={styles.inlineBtn} onClick={() => void sendOne(o.tmpId, o.text)}>
                    تلاش دوباره
                  </button>
                  <button
                    type="button"
                    className={styles.inlineBtn}
                    onClick={() => {
                      setText(o.text);
                      setOutbox((list) => list.filter((x) => x.tmpId !== o.tmpId));
                      inputRef.current?.focus();
                    }}
                  >
                    ویرایش
                  </button>
                </div>
              )}
            </div>
          ))}
          {unseen > 0 ? (
            <button type="button" className={styles.newPill} onClick={() => scrollToBottom(true)}>
              <ArrowDownIcon size={16} /> {toPersianDigits(unseen)} پیام تازه
            </button>
          ) : null}
        </div>

        {closed ? (
          <p className={styles.closedNote}>این سفارش تمام شده و چت آن بسته است.</p>
        ) : (
          <form
            className={styles.compose}
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <label className="sr-only" htmlFor={`chat-${orderId}`}>
              متن پیام
            </label>
            <textarea
              id={`chat-${orderId}`}
              ref={inputRef}
              rows={1}
              maxLength={MAX_LENGTH}
              value={text}
              className={styles.composeInput}
              placeholder="پیام خود را بنویسید"
              onChange={(e) => {
                setText(e.target.value);
                const el = e.currentTarget;
                el.style.height = 'auto';
                el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit();
                }
              }}
            />
            {count > MAX_LENGTH - 100 ? <span className={styles.count}>{toPersianDigits(`${count}/${MAX_LENGTH}`)}</span> : null}
            <button type="submit" className={styles.send} disabled={!text.trim()} aria-label="ارسال پیام">
              <SendIcon size={24} />
            </button>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
