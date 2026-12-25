'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toPersianDigits } from '@barrow/types';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { useLoginModal } from '@/components/auth/LoginModal';
import { tierInfo } from '@/components/order/ServicePicker';
import {
  Button,
  ConfirmDialog,
  DateText,
  ErrorState,
  LinkButton,
  Money,
  PageHeader,
  RouteLine,
  SkeletonPage,
  SkyField,
  StickyAction,
  Surface,
  toast,
  VehicleIcon,
} from '@/components/ui';
import { apiFetch, errorMessage, isApiError } from '@/lib/http/api';
import { useRouter } from '@/lib/motion/navigation';
import { formatOrderNumber } from '@/lib/orders/contact';
import { dispatchFirstLine } from '@/lib/orders/dispatch-text';
import { faAddress, shortAddress } from '@/lib/format/address';
import { missingStepHref, useDraftReady, useOrderDraft } from '@/lib/store/order-draft';
import type { OrderRecord } from '../_lib/order';
import { formatKm } from '../_lib/quote';
import styles from './placed.module.css';

export default function OrderPlacedPage() {
  return (
    <Suspense fallback={<SkeletonPage />}>
      <Gate />
    </Suspense>
  );
}

function Gate() {
  const ready = useDraftReady();
  const router = useRouter();
  const id = useSearchParams().get('id');
  const stored = useOrderDraft((s) => s.orderId);
  const orderId = id ?? stored;

  useEffect(() => {
    if (ready && !orderId) router.replace(missingStepHref(useOrderDraft.getState()) ?? '/order/details');
  }, [ready, orderId, router]);

  return ready && orderId ? <Placed orderId={orderId} /> : <SkeletonPage />;
}

const clock = (iso: string) =>
  new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));

/** Whole minutes until `iso`, kept current; null when there is no time limit. */
function useMinutesLeft(iso?: string) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    const t = window.setInterval(() => setNow(Date.now()), 10_000);
    return () => window.clearInterval(t);
  }, [iso]);
  return iso ? Math.max(0, Math.ceil((new Date(iso).getTime() - now) / 60_000)) : null;
}

function Placed({ orderId }: { orderId: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const { open: loginOpen, openLogin } = useLoginModal();
  const [asking, setAsking] = useState(false);

  const query = useQuery({
    queryKey: ['order', orderId],
    queryFn: ({ signal }) => apiFetch<OrderRecord>(`/api/orders/${encodeURIComponent(orderId)}`, { signal }),
    // Only while it is waiting, and only while the tab is visible.
    refetchInterval: (q) => (q.state.data?.status === 'placed' ? 5000 : false),
    refetchOnMount: 'always',
  });
  const order = query.data;
  const { refetch } = query;
  const left = useMinutesLeft(order?.searchExpiresAt);

  // Signing in again from the popup should load the order.
  const signedOut = isApiError(query.error) && query.error.status === 401;
  useEffect(() => {
    if (!loginOpen && signedOut) void refetch();
  }, [loginOpen, signedOut, refetch]);

  const status = order?.status;
  useEffect(() => {
    if (status && status !== 'placed' && status !== 'cancelled') router.replace(`/order/track/${orderId}`);
  }, [status, orderId, router]);

  const cancel = useMutation({
    mutationFn: () => apiFetch(`/api/orders/${orderId}/status`, { json: { status: 'cancelled' } }),
    onSuccess: () => {
      setAsking(false);
      toast.success('سفارش لغو شد');
      void qc.invalidateQueries({ queryKey: ['orders'] });
      void refetch();
    },
    onError: (e) => {
      setAsking(false);
      toast.error(errorMessage(e));
      // Most likely a courier took it meanwhile.
      void refetch();
    },
  });

  if (!order) {
    if (query.error) {
      const forbidden = isApiError(query.error) && query.error.status === 403;
      return (
        <>
          <PageHeader title="سفارش" backHref="/dashboard" />
          <ErrorState
            error={query.error}
            title={signedOut ? 'برای دیدن سفارش وارد شوید' : forbidden ? 'این سفارش مال شما نیست' : undefined}
            onRetry={signedOut || forbidden ? undefined : () => void refetch()}
            action={
              signedOut ? (
                <Button onClick={openLogin}>ورود</Button>
              ) : (
                <LinkButton href="/dashboard" variant="secondary">
                  خانه
                </LinkButton>
              )
            }
          />
        </>
      );
    }
    return <SkeletonPage />;
  }

  const cancelled = order.status === 'cancelled';
  const vehicle = tierInfo(order.tier);

  const again = () => {
    const d = useOrderDraft.getState();
    d.reset();
    d.setOrigin({ label: shortAddress(order.originAddress), address: order.originAddress, lat: order.originLat, lng: order.originLng });
    d.setDestination({ label: shortAddress(order.destinationAddress), address: order.destinationAddress, lat: order.destLat, lng: order.destLng });
    d.setTier(order.tier);
    d.setParcel(order.parcelDescription || '', order.declaredWeightKg || 1);
    d.setRecipient(order.recipientName || '', order.recipientPhone || '');
    d.setPaidBy(order.paidBy === 'recipient' ? 'recipient' : 'sender');
    router.push('/order/details');
  };

  const facts: Array<[string, React.ReactNode]> = [
    ['وسیله', vehicle?.label ?? '—'],
    ['مسافت', order.walkingDistanceM != null ? formatKm(order.walkingDistanceM) : '—'],
    ['وزن اعلام‌شده', `${toPersianDigits(order.declaredWeightKg)} کیلوگرم`],
    ['هزینه با', order.paidBy === 'recipient' ? 'گیرنده، نقدی هنگام تحویل' : 'فرستنده'],
    ['ثبت', <DateText key="d" value={order.createdAt} />],
  ];
  const number = formatOrderNumber(order.orderNumber);
  const expired = left === 0;
  const firstLine = dispatchFirstLine(order.dispatch);
  const waitLine = !order.searchExpiresAt
    ? firstLine
      ? null
      : 'به‌محض پذیرفتن یک سفیر خبرتان می‌کنیم.'
    : expired
      ? 'زمان انتظار تمام شده است. اگر سفیری نپذیرد، سفارش تا لحظاتی دیگر لغو می‌شود.'
      : `${order.searchWaitMinutes ? `تا ${toPersianDigits(order.searchWaitMinutes)} دقیقه دنبال سفیر می‌گردیم. ` : ''}اگر تا ساعت ${clock(order.searchExpiresAt)} سفیری قبول نکند، سفارش خودکار لغو می‌شود.`;

  return (
    <div className={styles.page}>
      {cancelled ? (
        <SkyField
          tone="night"
          barTitle={`سفارش ${number}`}
          backHref="/dashboard"
          title="این سفارش لغو شده است"
          lead={order.cancellationReason || 'برای ارسال دوباره، همان مشخصات را دوباره ثبت کنید.'}
          height={300}
        />
      ) : (
        <SkyField
          barTitle={`سفارش ${number}`}
          backHref="/dashboard"
          title="دنبال سفیر می‌گردیم"
          lead={[firstLine, waitLine].filter(Boolean).join(' ')}
          rings="searching"
          height={430}
          scene={<VehicleIcon tier={order.tier} tone="sky" size={104} state="moving" />}
        />
      )}

      <div className={`${styles.body} ui-stagger`}>
        {query.isError ? (
          <p className={styles.stale} role="status">
            وضعیت به‌روز نشد. دوباره تلاش می‌کنیم.
          </p>
        ) : null}

        <Surface padded>
          <RouteLine
            origin={{ label: faAddress(order.originAddress) }}
            destination={{ label: faAddress(order.destinationAddress) }}
            transitionName="route"
          />
        </Surface>

        <div className={styles.amount}>
          <span>کرایه</span>
          <Money amount={order.quotedPrice} size="xl" />
        </div>
        {cancelled ? null : (
          <p className={styles.pay}>
            {order.paymentStatus === 'paid'
              ? 'کرایه پرداخت شده است.'
              : order.paidBy === 'recipient'
                ? 'گیرنده هنگام تحویل پرداخت می‌کند.'
                : 'بعد از پذیرش سفیر پرداخت می‌کنید.'}
          </p>
        )}
        <dl className={styles.facts}>
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        {cancelled ? null : (
          <button type="button" className={styles.cancel} onClick={() => setAsking(true)}>
            لغو سفارش
          </button>
        )}
      </div>

      {cancelled ? (
        <StickyAction>
          <Button size="lg" block onClick={again}>
            ثبت دوباره
          </Button>
          <LinkButton href="/dashboard" variant="ghost" block>
            خانه
          </LinkButton>
        </StickyAction>
      ) : null}

      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        onConfirm={() => cancel.mutate()}
        loading={cancel.isPending}
        danger
        title="سفارش لغو شود؟"
        description="دیگر سفیری برای آن پیدا نمی‌شود."
        confirmLabel="لغو سفارش"
      />
    </div>
  );
}
