'use client';

import { LogoMark } from '@/components/brand/Logo';
import { PageHeader } from '@/components/ui/page-header';

/** Phone header. Older pages use it; new code can use <PageHeader /> or <SkyField />. */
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
    <PageHeader
      title={title}
      backHref={backHref}
      onBack={onBack}
      actions={right}
      leading={
        brand && !backHref && !onBack ? (
          <span className="ui-brand">
            <LogoMark height={31} title={title ? 'بارو' : undefined} />
            {title ? null : 'بارو'}
          </span>
        ) : undefined
      }
    />
  );
}

export default AppHeader;
