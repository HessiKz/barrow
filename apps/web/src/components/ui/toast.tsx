'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { CircleCheckIcon, AlertIcon, InfoIcon, CloseIcon } from '@/components/icons/v2';

export type ToastTone = 'success' | 'error' | 'info';
export type ToastOptions = {
  tone?: ToastTone;
  /** Milliseconds; 0 keeps it until dismissed. */
  duration?: number;
  action?: { label: string; onClick: () => void };
};
type Item = ToastOptions & { id: number; message: string; tone: ToastTone };

let items: Item[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function dismiss(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

function show(message: string, options: ToastOptions = {}) {
  const item: Item = { ...options, id: nextId++, message, tone: options.tone ?? 'info' };
  // The same message again replaces the old one; at most three at a time.
  items = [...items.filter((t) => t.message !== message), item].slice(-3);
  emit();
  return item.id;
}

/** toast.success('سفارش ثبت شد') — callable from anywhere on the client. */
export const toast = Object.assign(show, {
  success: (message: string, options?: ToastOptions) => show(message, { ...options, tone: 'success' }),
  error: (message: string, options?: ToastOptions) => show(message, { ...options, tone: 'error' }),
  dismiss,
});

const ICONS = { success: CircleCheckIcon, error: AlertIcon, info: InfoIcon };

function ToastItem({ item }: { item: Item }) {
  const [held, setHeld] = useState(false);
  const duration = item.duration ?? (item.action || item.tone === 'error' ? 7000 : 4000);
  useEffect(() => {
    if (!duration || held) return;
    const id = window.setTimeout(() => dismiss(item.id), duration);
    return () => window.clearTimeout(id);
  }, [duration, held, item.id]);
  const Icon = ICONS[item.tone];
  return (
    <div
      className={`ui-toast ui-toast--${item.tone}`}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <Icon size={22} />
      <span role={item.tone === 'error' ? 'alert' : 'status'}>{item.message}</span>
      {item.action ? (
        <button
          type="button"
          className="ui-toast-action"
          onClick={() => {
            item.action?.onClick();
            dismiss(item.id);
          }}
        >
          {item.action.label}
        </button>
      ) : null}
      <button type="button" className="ui-toast-close" aria-label="بستن پیام" onClick={() => dismiss(item.id)}>
        <CloseIcon size={18} />
      </button>
    </div>
  );
}

const EMPTY: Item[] = [];

/** Mounted once in the root layout. */
export function Toaster() {
  const list = useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => items,
    () => EMPTY,
  );
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready) return null;
  return createPortal(
    <div className="ui-toaster" dir="rtl">
      {list.map((item) => (
        <ToastItem key={item.id} item={item} />
      ))}
    </div>,
    document.body,
  );
}
