'use client';

import Link from 'next/link';
import { PageHeader } from '@/components/ui/page-header';
import { Surface, ListRow } from '@/components/ui/surface';
import { VehicleIcon } from '@/components/ui/vehicle-icon';
import { EnamadSeal } from '@/components/brand/EnamadSeal';
import { TIER_CHOICES } from '@/lib/courier/register-api';
import styles from './about.module.css';

export default function CourierAbout() {
  return (
    <>
      <PageHeader title="درباره بارو" backHref="/courier/settings" />
      <div className={`${styles.body} ui-stagger`}>
        <section className={styles.intro}>
          <h2>بارو، ارسال بار در شهر</h2>
          <p>
            بارو سفارش ارسال بار را به سفیرهایی می‌رساند که نزدیک مبدأ هستند. سفیر بار را با وسیلهٔ مناسب خودش، از مبدأ تا مقصد جابه‌جا می‌کند.
          </p>
        </section>

        <Surface title="وسیله‌ها" className={styles.surface}>
          {TIER_CHOICES.map((t) => (
            <ListRow
              key={t.tier}
              leading={<VehicleIcon tier={t.tier} size={48} />}
              title={t.label}
              subtitle={t.hint}
            />
          ))}
        </Surface>

        <Surface title="راه‌های ارتباط" className={styles.surface}>
          <ListRow href="/courier/support" title="پشتیبانی بارو" subtitle="تیکت باز کنید و پاسخ را همین‌جا ببینید" />
          <ListRow href="/courier/terms" title="قوانین و شرایط سفیران" />
        </Surface>

        <EnamadSeal />
        <p className={styles.small}>
          <Link href="/courier/support">به پشتیبانی بارو پیام دهید</Link>
        </p>
      </div>
    </>
  );
}
