'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { CardIcon, CashIcon, InfoIcon } from '@/components/icons/v2';
import { VehicleIcon } from '@/components/ui/vehicle-icon';
import { Money } from '@/components/ui/money';
import { DateText } from '@/components/ui/date-text';
import { ListRow, Surface, SectionHeading } from '@/components/ui/surface';
import { SkyField } from '@/components/ui/sky-field';
import { SkeletonStats, SkeletonList } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import { apiFetch } from '@/lib/http/api';
import { toPersianDigits } from '@barrow/types';
import styles from './wallet.module.css';

type Wallet = { walletId?: string; balance: number };
type Txn = { id: string; amount: number; type?: string; kind?: string; description?: string; createdAt: string };

/**
 * The sender wallet is switched off: no payment from it and no top-up. The page
 * says so and shows the balance and history only when there is something to show.
 */
export default function WalletPage() {
  const wallet = useQuery({ queryKey: ['wallet'], queryFn: () => apiFetch<Wallet>('/api/wallet'), staleTime: 60_000 });
  const txns = useQuery({ queryKey: ['transactions'], queryFn: () => apiFetch<Txn[] | null>('/api/transactions'), staleTime: 60_000 });
  const list = txns.data ?? [];
  const hasBalance = (wallet.data?.balance ?? 0) !== 0;
  const hasHistory = list.length > 0;

  return (
    <>
      <SkyField
        tone="night"
        height={330}
        barTitle="کیف پول"
        title="کیف پول هنوز فعال نیست"
        titleSize={28}
        lead="فعلاً کرایه را نقدی یا آنلاین می‌پردازید."
        scene={<VehicleIcon tier="four_wheel" tone="night" size={110} load={false} />}
        sceneAlign="left"
      />

      <div className={styles.body}>
        <section className={styles.group} aria-labelledby="pay-ways">
          <SectionHeading title="راه‌های پرداخت" />
          <div className={styles.plain}>
            <ListRow icon={<CashIcon size={23} />} title="نقدی" subtitle="هنگام برداشت یا تحویل بار" />
            <ListRow icon={<CardIcon size={23} />} title="آنلاین" subtitle="بعد از پذیرش سفیر، با همهٔ کارت‌ها" />
          </div>
        </section>

        {wallet.isPending && !wallet.data ? <SkeletonStats count={1} /> : null}
        {wallet.isError && !wallet.data ? <ErrorState error={wallet.error} onRetry={() => void wallet.refetch()} /> : null}
        {wallet.data && (hasBalance || hasHistory) ? (
          <Surface padded>
            <p className={styles.label}>موجودی</p>
            <p className={styles.balance}>
              <Money amount={wallet.data.balance} size="xl" />
            </p>
          </Surface>
        ) : null}

        {txns.isPending ? <SkeletonList rows={2} /> : null}
        {hasHistory ? (
          <section className={styles.group} aria-labelledby="txn-title">
            <SectionHeading title="تراکنش‌ها" />
            <div className={`${styles.plain} ui-stagger`}>
              {list.map((t) => (
                <ListRow
                  key={t.id}
                  title={t.description ? toPersianDigits(t.description) : 'تراکنش'}
                  subtitle={<DateText value={t.createdAt} mode="datetime" />}
                  trailing={<Money amount={t.amount} size="sm" signed />}
                />
              ))}
            </div>
          </section>
        ) : null}
        {!hasHistory && !hasBalance && wallet.data ? (
          <p className={styles.note}>
            <InfoIcon size={18} /> <span>تراکنشی ثبت نشده است. <Link href="/customer/support/new">سؤالی دارید؟ تیکت بسازید</Link></span>
          </p>
        ) : null}
      </div>
    </>
  );
}
