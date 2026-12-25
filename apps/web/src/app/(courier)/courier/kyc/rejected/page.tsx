'use client';

import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@/lib/motion/navigation';
import { ListRow } from '@/components/ui/surface';
import { Button, LinkButton } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/states';
import { SkeletonPage } from '@/components/ui/skeleton';
import { KycResultHero } from '@/components/courier/KycResultHero';
import { AlertIcon, FileIcon, SupportIcon} from '@/components/icons/v2';
import { COURIER_PROFILE_KEY, getCourierProfile, type CourierProfile } from '@/lib/courier/register-api';
import styles from './rejected.module.css';

/** Rejected (mockup 23 on night): the reviewer's reason as a row, and the ways back into registration. */
export default function CourierKycRejected() {
  const router = useRouter();
  const profileQ = useQuery({ queryKey: COURIER_PROFILE_KEY, queryFn: getCourierProfile });
  const p = profileQ.data as CourierProfile | null | undefined;

  useEffect(() => {
    if (!p) return;
    if (p.kycStatus === 'approved') router.replace('/courier');
    if (p.kycStatus === 'pending' && p.submitted) router.replace('/courier/kyc/pending');
    if (p.kycStatus === 'needs_in_person_review') router.replace('/courier/kyc/pending');
  }, [p, router]);

  if (profileQ.isPending) return <SkeletonPage />;
  if (profileQ.error) return <ErrorState error={profileQ.error} onRetry={() => void profileQ.refetch()} />;

  const reason = p?.rejectionReason?.trim();

  return (
    <main className={styles.screen}>
      <KycResultHero
        tone="night"
        progress={0.55}
        title="درخواست شما تأیید نشد"
        lead="می‌توانید مدارک یا اطلاعات را اصلاح کنید و دوباره بفرستید."
      />

      <div className={styles.body}>
        <section className={styles.section}>
          <h2 className={styles.h}>دلیل بررسی‌کننده</h2>
          <ul>
            <li>
              <ListRow
                icon={<AlertIcon size={23} />}
                iconTone="red"
                title={reason || 'دلیلی برای رد ثبت نشده است'}
                subtitle={reason ? undefined : 'برای پیگیری با پشتیبانی بارو تماس بگیرید.'}
                wrap
              />
            </li>
          </ul>
        </section>

        <div className={styles.actions}>
          <Button size="lg" block onClick={() => router.push('/courier/register/kyc')}>
            اصلاح اطلاعات و ثبت دوباره
          </Button>
          <ul>
            <li>
              <ListRow
                href="/courier/register/documents"
                icon={<FileIcon size={23} />}
                title="فقط مدارک را دوباره بفرستم"
              />
            </li>
            <li>
              <ListRow href="/courier/support/new" icon={<SupportIcon size={23} />} title="پرسش درباره این رد" />
            </li>
          </ul>
        </div>
      </div>
    </main>
  );
}
