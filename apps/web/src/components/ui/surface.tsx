import Link from 'next/link';
import type { ElementType, HTMLAttributes, ReactNode } from 'react';
import { CheckIcon, ChevronLeftIcon } from '@/components/icons/v2';
import { cn } from '@/lib/utils';

/** A washed group, never outlined. Use one surface with rows in it, not a card per item. */
export function Surface({
  as: Tag = 'div',
  title,
  action,
  padded,
  tone = 'default',
  className,
  children,
  ...props
}: HTMLAttributes<HTMLElement> & {
  as?: ElementType;
  title?: ReactNode;
  action?: ReactNode;
  padded?: boolean;
  /** default/well: wash. amber: peach (load or cash due only). deep: night. sky, white. */
  tone?: 'default' | 'deep' | 'amber' | 'well' | 'sky' | 'white';
}) {
  return (
    <Tag className={cn('ui-surface', `ui-surface--${tone}`, padded && 'ui-surface--padded', className)} {...props}>
      {title || action ? (
        <div className="ui-surface-head">
          <h2>{title}</h2>
          {action}
        </div>
      ) : null}
      {children}
    </Tag>
  );
}

/** A section heading on the white page: `.ui-h` of the kit. */
export function SectionHeading({ title, action, className }: { title: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('ui-h', className)}>
      <h2>{title}</h2>
      {action}
    </div>
  );
}

export type ListRowProps = {
  title: ReactNode;
  subtitle?: ReactNode;
  /** An icon, drawn in the tinted square at the start (right in RTL). */
  icon?: ReactNode;
  /** Colour of the icon square. */
  iconTone?: 'tint' | 'sky' | 'ink' | 'green' | 'red';
  /** Anything else at the start, without a square: Avatar, VehicleIcon. */
  leading?: ReactNode;
  /** Value, badge or control at the end. */
  trailing?: ReactNode;
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
  danger?: boolean;
  /** Chevron for rows that open something. Defaults to true for links. */
  chevron?: boolean;
  /** Let title and subtitle wrap instead of ending in an ellipsis. */
  wrap?: boolean;
  className?: string;
};

export function ListRow({
  title,
  subtitle,
  icon,
  iconTone,
  leading,
  trailing,
  href,
  onClick,
  disabled,
  danger,
  chevron = Boolean(href),
  wrap,
  className,
}: ListRowProps) {
  const content = (
    <>
      {icon ? (
        <span className={cn('ui-row-icon', `is-${iconTone ?? (danger ? 'red' : 'tint')}`)} aria-hidden="true">
          {icon}
        </span>
      ) : null}
      {leading ? <span className="ui-row-leading">{leading}</span> : null}
      <span className="ui-row-main">
        <span className="ui-row-title">{title}</span>
        {subtitle ? <span className="ui-row-sub">{subtitle}</span> : null}
      </span>
      {trailing ? <span className="ui-row-trailing">{trailing}</span> : null}
      {chevron ? <ChevronLeftIcon className="ui-row-chevron" size={20} /> : null}
    </>
  );
  const cls = cn('ui-row', (href || onClick) && 'is-action', danger && 'is-danger', wrap && 'is-wrap', className);
  if (href && !disabled) {
    return (
      <Link href={href} className={cls}>
        {content}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" className={cls} onClick={onClick} disabled={disabled}>
        {content}
      </button>
    );
  }
  return <div className={cls}>{content}</div>;
}

export function StatTile({
  label,
  value,
  hint,
  tone = 'default',
  href,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  tone?: 'default' | 'blue' | 'amber' | 'green' | 'red';
  href?: string;
  className?: string;
}) {
  const content = (
    <>
      <span className="ui-stat-value">{value}</span>
      <span className="ui-stat-label">{label}</span>
      {hint ? <span className="ui-stat-hint">{hint}</span> : null}
    </>
  );
  const cls = cn('ui-stat', `ui-stat--${tone}`, className);
  return href ? (
    <Link href={href} className={cls}>
      {content}
    </Link>
  ) : (
    <div className={cls}>{content}</div>
  );
}

/** One washed block holding StatTiles side by side. */
export function StatGrid({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('ui-stat-grid', className)}>{children}</div>;
}

/** Quiet green text with a check, for finished things (no tag). */
export function Done({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn('ui-done', className)}>
      <CheckIcon size={15} />
      {children}
    </span>
  );
}
