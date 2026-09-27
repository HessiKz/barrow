'use client';

import type { ReactNode } from 'react';

type SheetSize = 'compact' | 'medium' | 'tall';

const HEIGHT: Record<SheetSize, string> = {
  compact: 'min(32svh, 240px)',
  medium: 'min(48svh, 380px)',
  tall: 'min(52svh, 440px)',
};

export function BottomSheet({
  children,
  size = 'medium',
  footer,
  title,
  onBack,
}: {
  children: ReactNode;
  size?: SheetSize;
  footer?: ReactNode;
  title?: string;
  onBack?: () => void;
}) {
  return (
    <div
      className="order-sheet"
      style={{ maxHeight: HEIGHT[size] }}
      role="dialog"
      aria-label={title ?? 'سفارش'}
    >
      <div className="order-sheet-handle" aria-hidden />
      {(title || onBack) && (
        <div className="order-sheet-head">
          {onBack ? (
            <button type="button" className="order-sheet-back" onClick={onBack} aria-label="بازگشت">
              ‹
            </button>
          ) : (
            <span style={{ width: 28 }} />
          )}
          {title ? <h2 className="order-sheet-title">{title}</h2> : <span />}
          <span style={{ width: 28 }} />
        </div>
      )}
      <div className="order-sheet-body">{children}</div>
      {footer ? <div className="order-sheet-footer">{footer}</div> : null}
    </div>
  );
}

export default BottomSheet;
