'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRightIcon } from '@/components/icons/v2';
import { useVerticalDrag } from '@/lib/ui/use-drag';

type SheetSize = 'compact' | 'medium' | 'tall';

const HEIGHT: Record<SheetSize, string> = {
  compact: 'min(32svh, 240px)',
  medium: 'min(48svh, 380px)',
  tall: 'min(52svh, 440px)',
};

type Snap = 'peek' | 'rest' | 'full';
const PEEK_PX = 112;

/**
 * Non-modal sheet over a full-bleed map. Drag the handle to peek, rest (the
 * `size`) or full height. Its current height is published as --order-sheet-h on
 * <html> so map controls can stay clear of it.
 */
export function BottomSheet({
  children,
  size = 'medium',
  restHeight,
  footer,
  title,
  onBack,
}: {
  children: ReactNode;
  size?: SheetSize;
  /** Lock the rest height to a fixed CSS length so content changes never resize the sheet. */
  restHeight?: string;
  footer?: ReactNode;
  title?: string;
  onBack?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [snap, setSnap] = useState<Snap>('rest');
  const startHeight = useRef(0);
  // A drag ends with a click on the handle; that click must not toggle the sheet.
  const draggedRef = useRef(false);

  useEffect(() => setSnap('rest'), [size, title]);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty('--order-sheet-h', `${el.offsetHeight}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--order-sheet-h');
    };
  }, []);

  const styleFor = (s: Snap) =>
    s === 'peek'
      ? { height: `${PEEK_PX}px`, maxHeight: `${PEEK_PX}px` }
      : s === 'full'
        ? { height: 'calc(var(--app-vh) * 0.88)', maxHeight: 'calc(var(--app-vh) * 0.88)' }
        : restHeight
          ? { height: restHeight, maxHeight: restHeight }
          : { height: '', maxHeight: HEIGHT[size] };

  const drag = useVerticalDrag({
    onStart() {
      startHeight.current = ref.current?.offsetHeight ?? 0;
      ref.current?.classList.add('is-dragging');
    },
    onMove(dy) {
      const el = ref.current;
      if (!el || Math.abs(dy) < 4) return;
      const height = Math.min(window.innerHeight * 0.88, Math.max(PEEK_PX, startHeight.current - dy));
      el.style.height = el.style.maxHeight = `${height}px`;
    },
    onEnd(dy, velocity) {
      const el = ref.current;
      if (!el) return;
      el.classList.remove('is-dragging');
      if (Math.abs(dy) < 4) return;
      draggedRef.current = true;
      const order: Snap[] = ['peek', 'rest', 'full'];
      const at = order.indexOf(snap);
      const moved = Math.abs(dy) > 60 || Math.abs(velocity) > 0.5;
      const next = moved ? order[Math.min(2, Math.max(0, at + (dy < 0 ? 1 : -1)))] : snap;
      Object.assign(el.style, styleFor(next));
      setSnap(next);
    },
  });

  return (
    <div ref={ref} className="order-sheet" data-snap={snap} style={styleFor(snap)} role="region" aria-label={title ?? 'سفارش'}>
      <div className="order-sheet-grab" {...drag}>
        <button
          type="button"
          className="order-sheet-handle"
          aria-label={snap === 'full' ? 'کوچک کردن پنل' : 'بزرگ کردن پنل'}
          aria-expanded={snap !== 'peek'}
          // The button's touch area is taller than the bar. Drags start here too (the drag hook
          // ignores buttons, so this handler passes the press on to it).
          onPointerDown={(e) => {
            e.stopPropagation();
            drag.onPointerDown(e);
          }}
          onClick={(e) => {
            if (draggedRef.current) {
              draggedRef.current = false;
              return;
            }
            // Only taps on the bar toggle; the extra touch area below it passes taps to the title row.
            const bar = e.currentTarget.getBoundingClientRect();
            if (e.clientY > bar.top + bar.height) return;
            setSnap(snap === 'full' ? 'rest' : snap === 'rest' ? 'full' : 'rest');
          }}
        />
        {title || onBack ? (
          <div className="order-sheet-head">
            {onBack ? (
              <button type="button" className="ui-iconbtn ui-iconbtn--ghost ui-back" onClick={onBack} aria-label="بازگشت">
                <ArrowRightIcon size={24} />
              </button>
            ) : null}
            {title ? <h2 key={title} className="order-sheet-title">{title}</h2> : null}
          </div>
        ) : null}
      </div>
      <div className="order-sheet-body">{children}</div>
      {footer ? <div className="order-sheet-footer">{footer}</div> : null}
    </div>
  );
}

export default BottomSheet;
