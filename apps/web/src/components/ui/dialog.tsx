'use client';

import { useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from '@/components/icons/v2';
import { Button, IconButton } from '@/components/ui/button';
import { useModal } from '@/lib/ui/use-modal';
import { usePresence } from '@/lib/ui/use-presence';
import { cn } from '@/lib/utils';

export type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
};

export function Dialog({ open, onClose, title, description, children, actions, size = 'sm', className }: DialogProps) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const { mounted, closing } = usePresence(open);
  useModal(ref, open && mounted, onClose);
  if (!mounted) return null;

  return createPortal(
    <div className={cn('ui-modal', closing && 'is-closing')} dir="rtl">
      <div className="ui-backdrop" onClick={onClose} aria-hidden="true" />
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-t`}
        aria-describedby={description ? `${id}-d` : undefined}
        className={cn('ui-dialog', `ui-dialog--${size}`, className)}
      >
        <div className="ui-dialog-head">
          <h2 id={`${id}-t`}>{title}</h2>
          <IconButton label="بستن" onClick={onClose}>
            <CloseIcon size={22} />
          </IconButton>
        </div>
        {description ? <p id={`${id}-d`} className="ui-dialog-desc">{description}</p> : null}
        {children ? <div className="ui-dialog-body">{children}</div> : null}
        {actions ? <div className="ui-dialog-actions">{actions}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

/** A yes/no question. The confirm label is the verb of the action. */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  cancelLabel = 'انصراف',
  danger,
  loading,
  children,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: ReactNode;
  description?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
  children?: ReactNode;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} loading={loading} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Dialog>
  );
}
