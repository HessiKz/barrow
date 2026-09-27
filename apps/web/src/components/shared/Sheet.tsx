'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const EXIT_MS = 220;

/** Modal bottom sheet with enter/exit motion; closes on backdrop tap or Escape. */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  const titleId = useId();

  useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
      return;
    }
    if (!mounted) return;
    setClosing(true);
    const t = window.setTimeout(() => {
      setMounted(false);
      setClosing(false);
    }, EXIT_MS);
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
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!mounted || typeof document === 'undefined') return null;

  return createPortal(
    <div className={`bx-sheet-root${closing ? ' is-closing' : ''}`} dir="rtl">
      <button type="button" className="bx-sheet-backdrop" aria-label="بستن" onClick={onClose} />
      <div className="bx-sheet" role="dialog" aria-modal="true" aria-labelledby={title ? titleId : undefined}>
        <div className="bx-sheet-handle" aria-hidden="true" />
        {title ? (
          <div className="bx-sheet-head">
            <h2 id={titleId}>{title}</h2>
            <button type="button" className="bx-sheet-close" onClick={onClose} aria-label="بستن">
              ×
            </button>
          </div>
        ) : null}
        <div className="bx-sheet-body">{children}</div>
        {footer ? <div className="bx-sheet-footer">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

export default Sheet;
