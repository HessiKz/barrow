'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { KycResultHero } from '@/components/courier/KycResultHero';
import { Timeline } from '@/components/ui/timeline';
import { LinkButton } from '@/components/ui/button';
import { RadarIcon } from '@/components/icons/v2';
import { COURIER_PROFILE_KEY } from '@/lib/courier/register-api';
import { clearCourierKycDraft } from '@/lib/courier/kyc-draft';
import styles from './sent.module.css';

/** Registration sent: waiting for review (mockup 23 pattern). */
export default function CourierRegisterSent() {
  const qc = useQueryClient();
  useEffect(() => {
    clearCourierKycDraft();
    void qc.invalidateQueries({ queryKey: COURIER_PROFILE_KEY });
  }, [qc]);

  return (
    <main className={styles.screen}>
      <KycResultHero
        tone="day"
        progress={0.55}
        title="درخواست شما ثبت شد"
        lead="مدارک شما برای بررسی به مدیریت رسید. وضعیت را هر زمان در همین بخش ببینید."
      />

      <div className={styles.body}>
        <Timeline
          items={[
            { title: 'درخواست و مدارک ثبت شد', state: 'done' },
            { title: 'بررسی تیم بارو', state: 'current', detail: 'در حال انجام' },
            { title: 'شروع کار', state: 'todo', detail: 'بعد از تأیید', icon: <RadarIcon size={23} /> },
          ]}
        />
        <div className={styles.actions}>
          <LinkButton href="/courier/kyc/pending" size="lg" block>
            وضعیت درخواست
          </LinkButton>
          <Link className={styles.secondary} href="/courier/support">
            پرسش دارید؟ با پشتیبانی بارو در تماس باشید
          </Link>
        </div>
      </div>
    </main>
  );
}
