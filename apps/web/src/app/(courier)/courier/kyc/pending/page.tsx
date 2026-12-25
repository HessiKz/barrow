'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@/lib/motion/navigation';
import { Timeline } from '@/components/ui/timeline';
import { ListRow } from '@/components/ui/surface';
import { DateText } from '@/components/ui/date-text';
import { LinkButton, Button } from '@/components/ui/button';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { SkeletonPage } from '@/components/ui/skeleton';
import { KycResultHero } from '@/components/courier/KycResultHero';
import { CheckIcon, SupportIcon, HourglassIcon, RadarIcon } from '@/components/icons/v2';
import { COURIER_PROFILE_KEY, getCourierProfile, savedDocs, type CourierProfile } from '@/lib/courier/register-api';
import styles from './status.module.css';

/** Waiting for review, or in-person review (mockup 23). Approved and rejected have their own routes. */
export default function CourierKycStatus() {
  const router = useRouter();
  const profileQ = useQuery({ queryKey: COURIER_PROFILE_KEY, queryFn: getCourierProfile });
  const p = profileQ.data as CourierProfile | null | undefined;

  useEffect(() => {
    if (!p) return;
    if (p.kycStatus === 'approved') router.replace('/courier');
    if (p.kycStatus === 'rejected') router.replace('/courier/kyc/rejected');
    if (p.kycStatus === 'pending' && !p.submitted) router.replace('/courier/register/kyc');
  }, [p, router]);

  if (profileQ.isPending) return <SkeletonPage />;
  if (profileQ.error) return <ErrorState error={profileQ.error} onRetry={() => void profileQ.refetch()} />;
  if (!p) {
    return (
      <main className={styles.screen}>
        <EmptyState
          title="هنوز ثبت‌نام سفیر را شروع نکرده‌اید"
          description="برای دیدن وضعیت، ابتدا اطلاعات و مدارک را ثبت کنید."
          action={<LinkButton href="/courier/register/kyc" size="lg">شروع ثبت‌نام</LinkButton>}
        />
      </main>
    );
  }

  const inPerson = p.kycStatus === 'needs_in_person_review';
  const docs = savedDocs(p);
  const list = [
    { label: 'روی کارت ملی', ok: Boolean(docs.nationalFront) },
    { label: 'پشت کارت ملی', ok: Boolean(docs.nationalBack) },
    { label: 'شناسنامه', ok: Boolean(docs.birthCert) },
    { label: 'تصویر کاربری', ok: Boolean(docs.selfie) },
    { label: 'ویدئوی احراز', ok: Boolean(docs.liveness) },
    ...(p.tier !== 'on_foot' ? [{ label: 'عکس وسیله', ok: Boolean(docs.vehicle) }] : []),
  ];

  return (
    <main className={styles.screen}>
      <KycResultHero
        tone="day"
        progress={0.55}
        title={inPerson ? 'برای تأیید نیاز به مراجعه حضوری است' : 'مدارک را بررسی می‌کنیم'}
        lead={
          inPerson
            ? 'بررسی مدارک انجام شد، اما برای تأیید نهایی باید حضوری مراجعه کنید. تا آن زمان سفارشی به شما نشان داده نمی‌شود.'
            : 'نتیجه همین‌جا نشان داده می‌شود. لازم نیست کاری بکنید.'
        }
      />

      <div className={styles.body}>
        <Timeline
          items={[
            { title: 'مدارک رسید', state: 'done' },
            inPerson
              ? { title: 'مراجعه حضوری', state: 'current', detail: 'منتظر هماهنگی با پشتیبانی' }
              : { title: 'بررسی تیم بارو', state: 'current', detail: 'در حال انجام' },
            { title: 'شروع کار', state: 'todo', detail: 'بعد از تأیید', icon: <RadarIcon size={23} /> },
          ]}
        />

        {p.updatedAt ? (
          <p className={styles.meta}>
            آخرین به‌روزرسانی: <DateText value={p.updatedAt} mode="datetime" />
          </p>
        ) : null}

        {inPerson ? (
          <section className={styles.section}>
            <h2 className={styles.h}>همراه داشته باشید</h2>
            <p className={styles.note}>
              اصل مدارکی را که ارسال کرده‌اید همراه داشته باشید. برای هماهنگی مراجعه، با پشتیبانی بارو تماس بگیرید؛ مکان و زمان را پشتیبانی به شما اعلام می‌کند.
            </p>
            <ul className={styles.bring}>
              <li>کارت ملی یا کارت اتباع</li>
              <li>شناسنامه</li>
              {p.tier !== 'on_foot' ? <li>وسیله‌ای که ثبت کرده‌اید</li> : null}
            </ul>
          </section>
        ) : null}

        <section className={styles.section}>
          <h2 className={styles.h}>مدارک ارسال‌شده</h2>
          <ul>
            {list.map((d) => (
              <li key={d.label}>
                <ListRow
                  icon={d.ok ? <CheckIcon size={23} /> : <HourglassIcon size={23} />}
                  iconTone={d.ok ? 'ink' : 'tint'}
                  title={d.label}
                  subtitle={d.ok ? 'ارسال شد' : 'ارسال نشده'}
                />
              </li>
            ))}
          </ul>
        </section>

        <div className={styles.actions}>
          <LinkButton href="/courier/support/new" variant="secondary" block icon={<SupportIcon size={21} />}>
            {inPerson ? 'درخواست هماهنگی با پشتیبانی' : 'سؤالی دارید؟'}
          </LinkButton>
          <Button variant="ghost" block onClick={() => router.push('/courier')}>
            رفتن به صفحهٔ سفیر
          </Button>
          <Link className={styles.link} href="/courier/support">
            پشتیبانی بارو
          </Link>
        </div>
      </div>
    </main>
  );
}
