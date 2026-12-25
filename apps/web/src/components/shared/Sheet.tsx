'use client';

import { useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from '@/components/icons/v2';
import { useModal } from '@/lib/ui/use-modal';
import { usePresence } from '@/lib/ui/use-presence';
import { useVerticalDrag } from '@/lib/ui/use-drag';
import { cn } from '@/lib/utils';

export type SheetProps = {
  open: boolean;
  onClose: () => void;
  title?: string;
  /** Accessible name when there is no title. */
  label?: string;
  children: ReactNode;
  footer?: ReactNode;
  /**
   * Heights as fractions of the screen, smallest first, e.g. [0.45, 0.9].
   * Without them the sheet is as tall as its content.
   */
  snapPoints?: number[];
  initialSnap?: number;
};

/** Modal bottom sheet: drag the header down to close, Escape, focus trap. */
export function Sheet({ open, onClose, title, label, children, footer, snapPoints, initialSnap = 0 }: SheetProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const { mounted, closing } = usePresence(open, 220);
  const [snap, setSnap] = useState(initialSnap);
  const startHeight = useRef(0);
  useModal(ref, open && mounted, onClose);

  const snapHeight = (i: number) => `calc(var(--app-vh) * ${snapPoints?.[i] ?? 1})`;

  const drag = useVerticalDrag({
    onStart() {
      const el = ref.current;
      if (!el) return;
      startHeight.current = el.offsetHeight;
      el.style.transition = 'none';
    },
    onMove(dy) {
      const el = ref.current;
      if (!el) return;
      if (snapPoints) el.style.height = `${startHeight.current - dy}px`;
      else el.style.transform = `translateY(${Math.max(0, dy)}px)`;
    },
    onEnd(dy, velocity) {
      const el = ref.current;
      if (!el) return;
      el.style.transition = '';
      const flungDown = velocity > 0.6;
      if (!snapPoints) {
        if (dy > Math.min(140, el.offsetHeight * 0.35) || (flungDown && dy > 30)) onClose();
        el.style.transform = '';
        return;
      }
      const vh = window.innerHeight;
      const height = startHeight.current - dy;
      if (height < vh * snapPoints[0] * 0.65 || (flungDown && snap === 0)) {
        el.style.height = snapHeight(snap);
        onClose();
        return;
      }
      let next = snapPoints.reduce((best, p, i) => (Math.abs(p * vh - height) < Math.abs(snapPoints[best] * vh - height) ? i : best), 0);
      if (Math.abs(velocity) > 0.6) next = Math.min(snapPoints.length - 1, Math.max(0, snap + (velocity > 0 ? -1 : 1)));
      setSnap(next);
      el.style.height = snapHeight(next);
    },
  });

  if (!mounted) return null;

  return createPortal(
    <div className={cn('ui-modal', 'ui-modal--sheet', closing && 'is-closing')} dir="rtl">
      <div className="ui-backdrop" onClick={onClose} aria-hidden="true" />
      <div
        ref={ref}
        tabIndex={-1}
        className="ui-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : label ?? 'پنجره'}
        style={snapPoints ? { height: snapHeight(snap) } : undefined}
      >
        <div className="ui-sheet-grab" {...drag}>
          <span className="ui-sheet-handle" aria-hidden="true" />
          {title ? (
            <div className="ui-sheet-head">
              <h2 id={titleId}>{title}</h2>
              <button type="button" className="ui-iconbtn ui-iconbtn--ghost" onClick={onClose} aria-label="بستن">
                <CloseIcon size={20} />
              </button>
            </div>
          ) : null}
        </div>
        <div className="ui-sheet-body">{children}</div>
        {footer ? <div className="ui-sheet-footer">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

export default Sheet;
