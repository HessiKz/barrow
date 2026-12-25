'use client';

import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { SkyField } from '@/components/ui/sky-field';
import { Road } from '@/components/ui/route-line';
import { StickyAction } from '@/components/ui/sticky-action';
import { persianDigits } from '@/lib/courier/jalali';
import { cn } from '@/lib/utils';
import { COURIER_PROFILE_KEY, getCourierProfile, type CourierTierKey } from '@/lib/courier/register-api';
import styles from './CourierRegisterShell.module.css';

export type RegisterStepKey = 'identity' | 'guardian' | 'documents' | 'terms';

export const REGISTER_STEP_LABEL: Record<RegisterStepKey, string> = {
  identity: 'اطلاعات هویتی',
  guardian: 'تأیید سرپرست',
  documents: 'مدارک',
  terms: 'قوانین',
};

/**
 * Frame for one registration step. The sky field holds the bar (only the current
 * step is named) and the road; the chosen vehicle, or the walker, moves along it.
 */
export function RegisterScreen({
  title,
  lead,
  steps,
  current,
  tier,
  backHref,
  onBack,
  children,
  footer,
}: {
  title: string;
  lead?: ReactNode;
  steps: RegisterStepKey[];
  current: RegisterStepKey;
  /** The vehicle the person is choosing; when absent, the saved profile's vehicle, else the walker. */
  tier?: CourierTierKey | string;
  backHref?: string;
  onBack?: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const profileQ = useQuery({ queryKey: COURIER_PROFILE_KEY, queryFn: getCourierProfile });
  const shownTier = tier ?? profileQ.data?.tier ?? 'on_foot';
  const index = Math.max(0, steps.indexOf(current));
  const pos = (index + 1) / (steps.length + 1);
  return (
    <div className={styles.screen}>
      <SkyField
        barTitle="ثبت‌نام سفیر"
        barSubtitle={`${REGISTER_STEP_LABEL[current]}، قدم ${persianDigits(index + 1)} از ${persianDigits(steps.length)}`}
        backHref={backHref}
        onBack={onBack}
        height={150}
        className={styles.field}
        mark={false}
      >
        <div className={styles.road}>
          <Road progress={pos} tier={shownTier} size={56} />
        </div>
      </SkyField>
      <div className={styles.body}>
        <header className={styles.heading}>
          <h1>{title}</h1>
          {lead ? <p>{lead}</p> : null}
        </header>
        <div className={styles.content}>{children}</div>
      </div>
      {footer ? <StickyAction>{footer}</StickyAction> : null}
    </div>
  );
}

/** Plain explanation under a field or document: why it is needed. */
export function WhyNote({ children }: { children: ReactNode }) {
  return <p className={styles.why}>{children}</p>;
}

/** Full-width message for a failed step, with the step that fixes it. */
export function StepNotice({ tone = 'error', children }: { tone?: 'error' | 'info' | 'ok'; children: ReactNode }) {
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cn(styles.notice, styles[`notice_${tone}`])}>
      {children}
    </div>
  );
}
