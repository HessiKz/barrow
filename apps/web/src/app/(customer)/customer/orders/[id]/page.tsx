'use client';

import { use } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { orderFareAmount, toPersianDigits } from '@barrow/types';
import {
  Bill,
  BillList,
  BillSection,
  BillTotal,
  Button,
  DateText,
  ErrorState,
  IconButton,
  LinkButton,
  Money,
  RouteLine,
  SectionHeading,
  SkeletonPage,
  SkyField,
  Surface,
  Timeline,
  VehicleIcon,
  toast,
  type TimelineItem,
} from '@/components/ui';
import { RefreshIcon, ShareIcon, SupportIcon } from '@/components/icons/v2';
import { OrderCancelButton } from '@/components/order/OrderCancelButton';
import { OrderProgress } from '@/components/order/OrderProgress';
import { apiFetch, isApiError } from '@/lib/http/api';
import { faAddress, shortAddress } from '@/lib/format/address';
import { formatOrderNumber, telHref } from '@/lib/orders/contact';
import { paymentLine } from '@/lib/orders/payer';
import { isActiveOrder, isFinishedOrder, progressIndex } from '@/lib/orders/status';
import type { OrderView } from '@/lib/orders/types';
import { statusOf } from '@/lib/status';
import { useRouter } from '@/lib/motion/navigation';
import { useOrderDraft, type Tier } from '@/lib/store/order-draft';
import styles from './detail.module.css';

const TIER_LABEL: Record<string, string> = {
  four_wheel: 'گاری',
  hand_cart: 'چرخ‌دستی',
  two_wheel: 'دوچرخه',
  on_foot: 'پیاده',
};

/** Kilometres with Persian digits and the Persian decimal separator: «۱٫۹ کیلومتر». */
function formatKm(meters: number): string {
  return toPersianDigits((meters / 1000).toFixed(1)).replace('.', '٫');
}

/** A phone as a call link, for the bill rows. */
function CallLink({ phone }: { phone: string }) {
  const href = telHref(phone);
  if (!href) return <>{toPersianDigits(phone)}</>;
  return (
    <a href={href} className={styles.call}>
      {toPersianDigits(phone)}
    </a>
  );
}

/** Stages with the timestamp that marks each one. */
function stageTimeline(order: OrderView): TimelineItem[] {
  const stages: Array<{ title: string; at?: string | null }> = [
    { title: 'ثبت سفارش', at: order.createdAt },
    { title: 'سفیر پذیرفت', at: order.matchedAt },
    { title: 'بار تحویل گرفته شد', at: order.pickedUpAt },
    { title: 'در راه مقصد', at: null },
    { title: 'تحویل داده شد', at: order.deliveredAt },
  ];
  const reached = progressIndex(order.status);
  const cancelled = order.status === 'cancelled';
  const items: TimelineItem[] = [];

  const delivered = order.status === 'delivered' || order.status === 'paid' || order.status === 'closed';
  stages.forEach((stage, i) => {
    if (cancelled) {
      if (stage.at) items.push({ title: stage.title, time: <DateText value={stage.at} />, state: 'done' });
      return;
    }
    if (delivered) {
      items.push({ title: stage.title, time: stage.at ? <DateText value={stage.at} /> : undefined, state: 'done' });
      return;
    }
    const state: TimelineItem['state'] = i < reached ? 'done' : i === reached ? 'current' : 'todo';
    const time = stage.at && i <= reached ? <DateText value={stage.at} /> : undefined;
    items.push({ title: stage.title, time, state });
  });

  if (cancelled) {
    items.push({ title: 'سفارش لغو شد', time: order.cancelledAt ? <DateText value={order.cancelledAt} /> : undefined, state: 'failed' });
  }
  return items;
}

export default function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ['order', id],
    queryFn: () => apiFetch<OrderView>(`/api/orders/${id}`),
    refetchInterval: (q) => (isActiveOrder(q.state.data?.status) ? 12_000 : false),
  });
  const order = query.data;

  if (query.error && !order) {
    const forbidden = isApiError(query.error) && query.error.status === 403;
    const missing = isApiError(query.error) && query.error.status === 404;
    return (
      <>
        <SkyField barTitle="بارنامه" backHref="/customer/orders" title="بارنامه" titleSize={23} height={160} />
        <div className={styles.page}>
          <ErrorState
            error={query.error}
            title={forbidden ? 'این سفارش مال شما نیست' : missing ? 'این سفارش پیدا نشد' : undefined}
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
        <SkyField barTitle="بارنامه" backHref="/customer/orders" title="بارنامه" titleSize={23} height={160} />
        <SkeletonPage />
      </>
    );
  }

  const active = isActiveOrder(order.status);
  const finished = isFinishedOrder(order.status);
  const delivered = order.status === 'delivered' || order.status === 'paid' || order.status === 'closed';
  const fare = orderFareAmount(order);
  const number = toPersianDigits(formatOrderNumber(order.orderNumber));
  const title = delivered ? 'بار رسید' : order.status === 'cancelled' ? 'سفارش لغو شد' : statusOf('order', order.status).label;
  const origin = faAddress(order.originAddress);
  const destination = faAddress(order.destinationAddress);
  const fareText = fare != null ? `${toPersianDigits(fare)} تومان` : '';

  const share = async () => {
    const text = [`بارنامه ${number}`, `${origin} تا ${destination}`, fareText ? `کرایه: ${fareText}` : ''].filter(Boolean).join('\n');
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: `بارنامه ${number}`, text });
        return;
      }
      await navigator.clipboard.writeText(text);
      toast.success('متن بارنامه کپی شد');
    } catch (err) {
      // The person closed the share sheet: nothing to say.
      if (err instanceof DOMException && err.name === 'AbortError') return;
      toast.error('اشتراک‌گذاری انجام نشد. دوباره تلاش کنید.');
    }
  };

  const orderAgain = () => {
    const draft = useOrderDraft.getState();
    draft.setOrigin({ label: shortAddress(order.originAddress), address: order.originAddress, lat: order.originLat, lng: order.originLng });
    draft.setDestination({
      label: shortAddress(order.destinationAddress),
      address: order.destinationAddress,
      lat: order.destLat,
      lng: order.destLng,
    });
    if (order.tier) draft.setTier(order.tier as Tier);
    draft.setParcel(order.parcelDescription || '', order.declaredWeightKg || 1);
    draft.setRecipient(order.recipient?.name || order.recipientName || '', order.recipient?.phone || order.recipientPhone || '');
    if (order.walkingDistanceM) draft.setWalkingDistanceM(order.walkingDistanceM);
    router.push('/order');
  };

  const recipientName = order.recipient?.name || order.recipientName || '';
  const recipientPhone = order.recipient?.phone || order.recipientPhone || '';
  const courierPhone = order.courier?.phone || '';
  // A pending weight dispute is the one thing to do; the live panel steps back.
  const disputed = order.status === 'weight_dispute_pending' || order.dispute?.customerDecision === 'pending';
  const walk = order.tier === 'on_foot' && order.walkingDurationSec ? order.walkingDurationSec : null;

  return (
    <>
      <SkyField
        barTitle="بارنامه"
        barSubtitle={number}
        backHref="/customer/orders"
        actions={
          <IconButton label="اشتراک‌گذاری بارنامه" variant="ghost" onClick={() => void share()}>
            <ShareIcon size={24} />
          </IconButton>
        }
        title={title}
        titleSize={28}
        height={196}
        scene={active ? undefined : <VehicleIcon tier={order.tier} tone="sky" size={84} />}
        sceneAlign="left"
      >
        {active ? <OrderProgress status={order.status} tier={order.tier} onWhite={false} size={44} /> : null}
      </SkyField>

      <div className={styles.page}>
        {disputed ? (
          <Surface tone="amber" padded className={styles.notice} role="status">
            <p>وزن بسته با اعلام شما فرق دارد. قبل از ادامه سفر باید قیمت جدید را تأیید یا رد کنید.</p>
            <LinkButton href={`/order/dispute/${order.id}`} variant="primary" block>
              بررسی اختلاف وزن
            </LinkButton>
          </Surface>
        ) : null}

        {active ? (
          <LinkButton href={`/order/track/${order.id}`} variant="primary" size="lg" block>
            پیگیری زنده روی نقشه
          </LinkButton>
        ) : null}

        <Bill className={styles.bill}>
          <BillSection className={styles.routeSection}>
            <RouteLine
              variant="vertical"
              origin={{
                label: origin,
                detail: order.pickedUpAt ? (
                  <>
                    برداشت <DateText value={order.pickedUpAt} mode="datetime" />
                  </>
                ) : (
                  'مبدأ'
                ),
              }}
              destination={{
                label: destination,
                detail: order.deliveredAt ? (
                  <>
                    تحویل <DateText value={order.deliveredAt} mode="datetime" />
                  </>
                ) : (
                  'مقصد'
                ),
              }}
            />
          </BillSection>

          <BillSection className={styles.facts}>
            <BillList
              items={[
                {
                  label: 'گیرنده',
                  value: recipientName ? (
                    <>
                      {recipientName}
                      {recipientPhone ? (
                        <>
                          <br />
                          <CallLink phone={recipientPhone} />
                        </>
                      ) : null}
                    </>
                  ) : null,
                },
                {
                  label: 'سفیر',
                  value: order.courier?.name ? (
                    <>
                      {order.courier.name}
                      {courierPhone ? (
                        <>
                          <br />
                          <CallLink phone={courierPhone} />
                        </>
                      ) : null}
                    </>
                  ) : null,
                },
                { label: 'نوع سفیر', value: TIER_LABEL[order.tier] ?? null },
                {
                  label: 'وزن بار',
                  value: order.declaredWeightKg ? `${toPersianDigits(order.declaredWeightKg)} کیلو` : null,
                },
                {
                  label: 'مسافت',
                  value: order.walkingDistanceM ? `${formatKm(order.walkingDistanceM)} کیلومتر` : null,
                },
                walk ? { label: 'زمان پیاده‌روی', value: `${toPersianDigits(Math.round(walk / 60))} دقیقه` } : null,
              ]}
            />
          </BillSection>

          <BillSection>
            <BillTotal title="کرایه" note={paymentLine(order)}>
              {fare != null ? <Money amount={fare} size="xl" /> : <span>—</span>}
            </BillTotal>
          </BillSection>
        </Bill>

        <div className={styles.links}>
          {finished ? (
            <Button size="lg" block variant="secondary" icon={<RefreshIcon />} onClick={orderAgain}>
              تکرار سفارش
            </Button>
          ) : null}
          <LinkButton href="/customer/support/new" variant="secondary" size="lg" block icon={<SupportIcon />}>
            گزارش مشکل
          </LinkButton>
        </div>

        <OrderCancelButton
          orderId={id}
          status={order.status}
          hint={
            order.status === 'placed'
              ? 'سفارش لغو شود؟ دیگر سفیری برای آن پیدا نمی‌شود.'
              : 'سفارش لغو شود؟ سفیر از این سفر خارج می‌شود.'
          }
          onCancelled={() => {
            void qc.invalidateQueries({ queryKey: ['orders'] });
            router.replace('/customer/orders');
          }}
        />

        <section className={styles.section} aria-label="روند سفارش">
          <SectionHeading title="روند سفارش" />
          <Timeline items={stageTimeline(order)} />
        </section>
      </div>
    </>
  );
}
