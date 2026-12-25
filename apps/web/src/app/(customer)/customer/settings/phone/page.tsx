'use client';

import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@/lib/motion/navigation';
import { PhoneChangeForm } from '@/components/account/PhoneChangeForm';
import { PageHeader } from '@/components/ui/page-header';
import { ME_QUERY_KEY, fetchMe } from '@/lib/auth/me';
import { SkeletonPage } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import styles from '@/components/account/account.module.css';

export default function CustomerPhoneChange() {
  const router = useRouter();
  const me = useQuery({ queryKey: ME_QUERY_KEY, queryFn: fetchMe, staleTime: 15_000 });

  return (
    <>
      <PageHeader title="تغییر شماره موبایل" backHref="/customer/settings" />
      <div className={styles.page}>
        {me.isPending ? <SkeletonPage /> : null}
        {me.isError ? <ErrorState error={me.error} onRetry={() => void me.refetch()} /> : null}
        {me.data ? (
          <PhoneChangeForm currentPhone={me.data.phone} onDone={(id) => router.push(`/customer/support/${id}`)} />
        ) : null}
      </div>
    </>
  );
}
