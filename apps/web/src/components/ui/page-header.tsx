'use client';

import Link from 'next/link';
import { ArrowRightIcon } from '@/components/icons/v2';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type PageHeaderProps = {
  title?: ReactNode;
  subtitle?: ReactNode;
  backHref?: string;
  onBack?: () => void;
  /** Replaces the back button, e.g. the logo on a home screen. */
  leading?: ReactNode;
  actions?: ReactNode;
  /** bar: sticky sky bar (phones). page: large in-page title. Screens with a title and scene use <SkyField />. */
  variant?: 'bar' | 'page';
  className?: string;
};

export function PageHeader({ title, subtitle, backHref, onBack, leading, actions, variant = 'bar', className }: PageHeaderProps) {
  // RTL: "back" points right.
  const icon = <ArrowRightIcon size={25} />;
  return (
    <header className={cn('ui-header', `ui-header--${variant}`, className)}>
      {backHref ? (
        <Link href={backHref} className="ui-iconbtn ui-iconbtn--ghost" aria-label="بازگشت">
          {icon}
        </Link>
      ) : onBack ? (
        <button type="button" className="ui-iconbtn ui-iconbtn--ghost" onClick={onBack} aria-label="بازگشت">
          {icon}
        </button>
      ) : (
        leading
      )}
      <div className="ui-header-text">
        {title ? <h1>{title}</h1> : null}
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
      {actions ? <div className="ui-header-actions">{actions}</div> : null}
    </header>
  );
}
