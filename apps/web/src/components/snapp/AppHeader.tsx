'use client';

import Link from 'next/link';
import { Logo } from '@/components/brand/Logo';

export function AppHeader({
  title,
  brand = true,
  backHref,
  onBack,
  right,
}: {
  title?: string;
  brand?: boolean;
  backHref?: string;
  onBack?: () => void;
  right?: React.ReactNode;
}) {
  return (
    <header className="bx-header">
      {backHref || onBack ? (
        backHref ? (
          <Link href={backHref} className="bx-icon-btn" aria-label="بازگشت">
            ‹
          </Link>
        ) : (
          <button type="button" className="bx-icon-btn" onClick={onBack} aria-label="بازگشت">
            ‹
          </button>
        )
      ) : brand ? (
        <div className="bx-brand-mark">
          <Logo size={48} />
          <span>بارو</span>
        </div>
      ) : (
        <span className="bx-header-spacer" />
      )}
      {title ? <h1 className="bx-header-title">{title}</h1> : <span className="bx-header-spacer grow" />}
      <div className="bx-header-right">{right ?? <span className="bx-header-spacer" />}</div>
    </header>
  );
}

export default AppHeader;
