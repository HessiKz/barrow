'use client';

import { use, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toPersianDigits } from '@barrow/types';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LinkButton,
  Money,
  PageHeader,
  SkeletonPage,
  SkyField,
  SuccessCheck,
  Surface,
  toast,
} from '@/components/ui';
import { CheckIcon } from '@/components/icons/v2';
import { apiFetch, errorMessage, isApiError } from '@/lib/http/api';
import { formatOrderNumber } from '@/lib/orders/contact';
import type { OrderView } from '@/lib/orders/types';
import { useRouter } from '@/lib/motion/navigation';
import styles from './dispute.module.css';

type Decision = 'accepted' | 'rejected';

export default function DisputePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const qc = useQueryClient();
  const [confirmReject, setConfirmReject] = useState(false);

  const query = useQuery({
    queryKey: ['order', id],
    queryFn: () => apiFetch<OrderView>(`/api/orders/${id}`),
    refetchInterval: (q) => {
      const o = q.state.data;
      const open = o?.status === 'weight_dispute_pending' && o.dispute?.customerDecision !== 'accepted' && o.dispute?.customerDecision !== 'rejected';
      return open ? 5_000 : false;
    },
  });
  const order = query.data;

  const decide = useMutation({
    mutationFn: (decision: Decision) =>
      apiFetch<{ decision: Decision }>(`/api/orders/${id}/dispute/decision`, { json: { decision } }),
    onSuccess: async (result) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['order', id] }),
        qc.invalidateQueries({ queryKey: ['orders'] }),
      ]);
      setConfirmReject(false);
      if (result.decision === 'accepted') {
        toast.success('قیمت جدید تأیید شد');
        router.replace(`/order/track/${id}`);
      } else {
        toast.success('سفارش لغو شد');
        router.replace('/customer/orders');
      }
    },
  });

  if (query.error && !order) {
    const forbidden = isApiError(query.error) && query.error.status === 403;
    return (
      <>
        <PageHeader title="بررسی وزن" backHref={`/order/track/${id}`} />
        <div style={{ padding: 16 }}>
          <ErrorState
            error={query.error}
            title={forbidden ? 'این سفارش مال شما نیست' : undefined}
            onRetry={() => void query.refetch()}
            action={<LinkButton href="/customer/orders" variant="ghost">سفارش‌های من</LinkButton>}
          />
        </div>
      </>
    );
  }
  if (!order) {
    return (
      <>
        <PageHeader title="بررسی وزن" backHref={`/order/track/${id}`} />
        <SkeletonPage />
      </>
    );
  }

  const d = order.dispute;
  const decided = d && (d.customerDecision === 'accepted' || d.customerDecision === 'rejected');
  const open = !decided && order.status === 'weight_dispute_pending' && Boolean(d);
  const originalW = d?.originalWeightKg ?? order.declaredWeightKg ?? 0;
  const flaggedW = d?.flaggedWeightKg ?? 0;
  const originalP = d?.originalPrice ?? order.quotedPrice ?? 0;
  const revisedP = d?.revisedPrice ?? 0;
  const priceDiff = revisedP - originalP;
  const title = `سفارش ${formatOrderNumber(order.orderNumber)}`;
  const number = toPersianDigits(formatOrderNumber(order.orderNumber));

  if (decided) {
    const accepted = d?.customerDecision === 'accepted';
    return (
      <>
        <SkyField barTitle="بررسی وزن" barSubtitle={number} backHref={`/order/track/${id}`} title={accepted ? 'قیمت تأیید شد' : 'سفارش لغو شد'} titleSize={28} height={196} tone={accepted ? 'day' : 'night'}>
          {accepted ? <SuccessCheck label="قیمت جدید تأیید شد" size={96} /> : null}
        </SkyField>
        <div className={styles.page}>
          <p className={styles.lead}>{accepted ? 'قیمت جدید را تأیید کردید. سفر ادامه دارد.' : 'سفارش به‌خاطر رد قیمت جدید لغو شد.'}</p>
          <LinkButton href={accepted ? `/order/track/${id}` : '/customer/orders'} size="lg" block>
            {accepted ? 'پیگیری سفارش' : 'سفارش‌های من'}
          </LinkButton>
        </div>
      </>
    );
  }

  if (!open) {
    return (
      <>
        <PageHeader title="بررسی وزن" backHref={`/order/track/${id}`} />
        <div className={styles.page}>
          <EmptyState
            title="اختلاف وزنی برای این سفارش نیست"
            description={`${title} در حال حاضر منتظر تصمیم شما نیست.`}
            action={<LinkButton href={`/customer/orders/${id}`} variant="outline">جزئیات سفارش</LinkButton>}
          />
        </div>
      </>
    );
  }

  return (
    <>
      <SkyField barTitle="بررسی وزن" barSubtitle={number} backHref={`/order/track/${id}`} title="وزن بسته فرق دارد" titleSize={28} height={160} tone="day" />
      <div className={styles.page}>
        <Surface tone="amber" padded className={styles.peach} aria-label="مقایسهٔ وزن و کرایه">
          <p className={styles.peachLead}>سفیر وزن واقعی بسته را ثبت کرده است. تأیید قیمت جدید یا لغو سفارش با شماست.</p>
          <table className={styles.compare}>
            <thead>
              <tr>
                <th scope="col">
                  <span className="sr-only">مورد</span>
                </th>
                <th scope="col">اعلام شما</th>
                <th scope="col">ثبت سفیر</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">وزن</th>
                <td className={styles.cmpValue}>{toPersianDigits(originalW)} کیلو</td>
                <td className={styles.cmpValue}>{flaggedW ? `${toPersianDigits(flaggedW)} کیلو` : '—'}</td>
              </tr>
              <tr className={styles.priceRow}>
                <th scope="row">کرایه</th>
                <td>
                  <Money amount={originalP} size="sm" />
                </td>
                <td>
                  <Money amount={revisedP || null} size="md" due={priceDiff > 0} />
                </td>
              </tr>
              {priceDiff > 0 ? (
                <tr>
                  <th scope="row">اختلاف</th>
                  <td aria-hidden="true" />
                  <td className={styles.diff}>
                    +<Money amount={priceDiff} size="sm" />
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </Surface>

        <section className={styles.choices} aria-label="نتیجهٔ هر انتخاب">
          <div className={styles.choice}>
            <b>تأیید قیمت جدید</b>
            <p>سفر با وزن و کرایه جدید ادامه پیدا می‌کند. اگر پیش از این پرداخت کرده‌اید، تفاوت مبلغ باقی می‌ماند.</p>
          </div>
          <div className={styles.choice}>
            <b>رد قیمت و لغو سفارش</b>
            <p>سفارش لغو می‌شود و سفیر به مبدأ برمی‌گردد. این کار قابل برگشت نیست.</p>
          </div>
        </section>

        <div className={styles.actions}>
          {decide.isError ? (
            <p role="alert" className={styles.error}>
              {errorMessage(decide.error)}
            </p>
          ) : null}
          <Button
            size="lg"
            block
            icon={<CheckIcon />}
            loading={decide.isPending && decide.variables === 'accepted'}
            disabled={decide.isPending}
            onClick={() => decide.mutate('accepted')}
          >
            تأیید قیمت جدید
          </Button>
          <Button variant="danger-ghost" block disabled={decide.isPending} onClick={() => setConfirmReject(true)}>
            رد قیمت و لغو سفارش
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmReject}
        onClose={() => setConfirmReject(false)}
        onConfirm={() => decide.mutate('rejected')}
        title="سفارش لغو شود؟"
        description="با رد قیمت جدید، سفارش لغو می‌شود و سفیر به مبدأ برمی‌گردد."
        confirmLabel={decide.isPending && decide.variables === 'rejected' ? 'در حال لغو…' : 'بله، لغو کن'}
        danger
        loading={decide.isPending}
      />
    </>
  );
}
