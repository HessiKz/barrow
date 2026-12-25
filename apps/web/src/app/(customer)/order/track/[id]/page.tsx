'use client';

import { use, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { orderFareAmount, toPersianDigits } from '@barrow/types';
import {
  Avatar,
  Badge,
  ErrorState,
  IconButton,
  LinkButton,
  Money,
  PageHeader,
  RouteLine,
  RouteLoader,
  SkeletonPage,
  Surface,
} from '@/components/ui';
import { ArrowRightIcon, ChevronRightIcon, MessageIcon, PhoneIcon } from '@/components/icons/v2';
import Map from '@/components/shared/MapView';
import { BottomSheet } from '@/components/order/BottomSheet';
import { OrderCancelButton } from '@/components/order/OrderCancelButton';
import { OrderChatPopup } from '@/components/order/OrderChat';
import { OrderProgress } from '@/components/order/OrderProgress';
import { PackageCard, PartyCard } from '@/components/order/PartyCard';
import { SenderPayment } from '@/components/order/SenderPayment';
import { apiFetch, isApiError } from '@/lib/http/api';
import { faAddress, shortAddress } from '@/lib/format/address';
import { telHref } from '@/lib/orders/contact';
import { paymentLine } from '@/lib/orders/payer';
import { useLiveLocation, type LiveState } from '@/lib/orders/use-live-location';
import { isActiveOrder, isChatClosed, isFinishedOrder, pickedUpLine, statusHint } from '@/lib/orders/status';
import type { OrderView } from '@/lib/orders/types';
import { dispatchFirstLine } from '@/lib/orders/dispatch-text';
import { useOrderRoute } from '@/lib/orders/use-order-route';
import { statusOf } from '@/lib/status';
import { useRouter } from '@/lib/motion/navigation';
import styles from './track.module.css';

const TOP_BAR_PX = 72;

/** The courier as the sender sees them: «سفیر دوچرخه، ۲۱۴ سفر». Trips only when there are some; no rating. */
function courierSub(tier?: string | null, trips?: number | null): string {
  const label = tier ? TIER_LABEL[tier] : undefined;
  const who = label ? `سفیر ${label}` : 'سفیر';
  return trips && trips > 0 ? `${who}، ${toPersianDigits(trips)} سفر` : who;
}

/** The courier's row: photo and name, then call and chat as two 44px icon buttons. */
function CourierRow({ orderId, courier, closed }: { orderId: string; courier: NonNullable<OrderView['courier']>; closed: boolean }) {
  const [chat, setChat] = useState(false);
  const name = courier.name || 'سفیر';
  const href = telHref(courier.phone);
  // Home's «گفتگو» link goes to the tracking page with ?chat=1: open the chat there.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('chat') === '1') setChat(true);
  }, []);
  const trips = typeof courier.completedTrips === 'number' ? courier.completedTrips : null;
  return (
    <>
      <div className={styles.courier}>
        <Avatar name={name} src={courier.photo} size={44} />
        <div className={styles.courierCopy}>
          <b>{name}</b>
          <span>{courierSub(courier.tier, trips)}</span>
        </div>
        <div className={styles.courierActions}>
          {href ? (
            <a href={href} className="ui-iconbtn ui-iconbtn--tint" aria-label="تماس با سفیر" title="تماس با سفیر">
              <PhoneIcon size={22} />
            </a>
          ) : (
            <button type="button" className="ui-iconbtn ui-iconbtn--tint" disabled aria-label="شماره‌ای برای تماس نیست" title="شماره‌ای برای تماس نیست">
              <PhoneIcon size={22} />
            </button>
          )}
          <IconButton label="گفتگو" variant="tint" onClick={() => setChat(true)}>
            <MessageIcon size={22} />
          </IconButton>
        </div>
      </div>
      <OrderChatPopup
        orderId={orderId}
        open={chat}
        onClose={() => setChat(false)}
        title="گفتگو با سفیر"
        peer={name}
        photo={courier.photo}
        phone={courier.phone}
        closed={closed}
      />
    </>
  );
}

const TIER_LABEL: Record<string, string> = {
  four_wheel: 'گاری',
  hand_cart: 'چرخ‌دستی',
  two_wheel: 'دوچرخه',
  on_foot: 'پیاده',
};

/** Height of the order sheet in px, rounded so the map does not refit on every pixel of a drag. */
function useSheetHeight(ready: boolean): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const el = ready ? document.querySelector<HTMLElement>('.order-sheet') : null;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setHeight(Math.round(el.offsetHeight / 16) * 16));
    observer.observe(el);
    return () => observer.disconnect();
  }, [ready]);
  return height;
}

const LIVE_TEXT: Record<LiveState, string> = {
  idle: '',
  connecting: 'در حال اتصال به موقعیت سفیر…',
  waiting: 'منتظر اولین موقعیت سفیر…',
  live: 'موقعیت سفیر روی نقشه زنده است',
  retrying: 'اتصال قطع شد. دوباره وصل می‌شویم…',
  limited: 'درخواست‌ها زیاد شده. کمی بعد دوباره وصل می‌شویم.',
  ended: '',
  forbidden: 'دسترسی به موقعیت سفیر ندارید.',
  unauthorized: 'برای دیدن موقعیت زنده دوباره وارد شوید.',
  unavailable: 'موقعیت سفیر در دسترس نیست.',
};

export default function TrackPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();

  const query = useQuery({
    queryKey: ['order', id],
    queryFn: () => apiFetch<OrderView>(`/api/orders/${id}`),
    refetchInterval: (q) => (isActiveOrder(q.state.data?.status) ? 12_000 : false),
  });
  const order = query.data;
  const active = isActiveOrder(order?.status);
  const finished = isFinishedOrder(order?.status);

  // Finished orders have a summary page: send the person there.
  useEffect(() => {
    if (order && finished) router.replace(`/customer/orders/${id}`);
  }, [order, finished, id, router]);

  // Given back («placed» again): the pin is cleared and the next courier starts from nothing.
  const live = useLiveLocation(id, active && order?.status !== 'placed');

  // The stream knows the trip is over before the next poll does.
  const { refetch } = query;
  useEffect(() => {
    if (live.state === 'ended') void refetch();
  }, [live.state, refetch]);

  const route = useOrderRoute(id, order, active);

  const markers = useMemo(() => {
    if (!order) return [];
    return [
      { lat: order.originLat, lng: order.originLng, label: 'مبدأ', icon: 'start' as const },
      { lat: order.destLat, lng: order.destLng, label: 'مقصد', icon: 'end' as const },
      // The courier marker is the order's own vehicle, on the sky circle; it moves to each new position.
      ...(live.location
        ? [{ lat: live.location.lat, lng: live.location.lng, label: 'سفیر', icon: 'courier' as const, tier: order.tier }]
        : []),
    ];
  }, [order, live.location]);

  const center = useMemo((): [number, number] | undefined => {
    if (live.location) return [live.location.lat, live.location.lng];
    if (!order) return undefined;
    return [order.originLat, order.originLng];
  }, [order, live.location]);

  const sheetHeight = useSheetHeight(Boolean(order) && !finished);
  const insets = useMemo(() => ({ top: TOP_BAR_PX, bottom: sheetHeight, left: 0, right: 0 }), [sheetHeight]);

  const back = () => {
    if (window.history.length > 1) router.back();
    else router.replace('/customer/orders');
  };

  if (query.error && !order) {
    const forbidden = isApiError(query.error) && query.error.status === 403;
    const missing = isApiError(query.error) && query.error.status === 404;
    return (
      <div className={styles.stage}>
        <PageHeader title="پیگیری سفارش" onBack={back} />
        <div style={{ padding: 16 }}>
          <ErrorState
            error={query.error}
            title={forbidden ? 'این سفارش مال شما نیست' : missing ? 'این سفارش پیدا نشد' : undefined}
            onRetry={() => void query.refetch()}
            action={<LinkButton href="/customer/orders" variant="ghost">سفارش‌های من</LinkButton>}
          />
        </div>
      </div>
    );
  }

  if (!order || finished) {
    return (
      <div className={styles.stage}>
        <PageHeader title="پیگیری سفارش" onBack={back} />
        {finished ? <RouteLoader label="در حال باز کردن خلاصهٔ سفارش…" /> : <SkeletonPage />}
      </div>
    );
  }

  // While `placed` (also after a courier gave it back) there is no courier to wait for.
  const liveText = active && order.status !== 'placed' ? LIVE_TEXT[live.state] : '';
  const showLiveDot = live.state === 'live';
  const chatClosed = isChatClosed(order.status);
  const fare = orderFareAmount(order);
  const picked = order.status === 'picked_up' || order.status === 'in_transit';
  // Paid: the fare box is neutral; amber stays while payment is still owed.
  const paid = order.paymentStatus === 'paid' || order.paymentStatus === 'verified';

  return (
    <div className={styles.stage}>
      <div className={styles.map}>
        <Map
          center={center}
          markers={markers}
          polyline={route.polyline}
          distanceMeters={route.distanceMeters ?? order.walkingDistanceM ?? undefined}
          durationSec={route.durationSec}
          insets={insets}
          followCourier={Boolean(live.location)}
          showTraffic
          // Live times are not shown: the route chip would show a time that is not an arrival.
          showRouteChip={false}
        />
      </div>

      <div className={styles.top}>
        <IconButton label="بازگشت" variant="float" onClick={back}>
          <ArrowRightIcon size={24} />
        </IconButton>
      </div>

      <BottomSheet size="tall">
        <div className={styles.sheetBody}>
          <div className={styles.head}>
            <div className={styles.headCopy}>
              <h2 className={styles.title}>{order.status === 'delivered' ? 'بار رسید' : statusOf('order', order.status).label}</h2>
              <p className={styles.sub}>
                {order.pickedUpAt
                  ? pickedUpLine(order.pickedUpAt)
                  : ((order.status === 'placed' ? dispatchFirstLine(order.dispatch) : null) ?? statusHint(order.status))}
              </p>
            </div>
            {picked ? <Badge tone="amber">بار دست سفیر است</Badge> : null}
          </div>

          <OrderProgress
            status={order.status}
            tier={order.tier}
            onWhite
            size={52}
            start={shortAddress(order.originAddress)}
            end={shortAddress(order.destinationAddress)}
          />

          {liveText ? (
            <p className={styles.live} aria-live="polite">
              <span className={`${styles.dot}${showLiveDot ? ` ${styles.isLive}` : ''}`} aria-hidden="true" />
              {liveText}
            </p>
          ) : null}

          {order.status === 'weight_dispute_pending' ? (
            <Surface tone="amber" className={styles.notice} role="status">
              <p>وزن بسته با اعلام شما فرق دارد. قبل از ادامه باید قیمت جدید را تأیید یا رد کنید.</p>
              <LinkButton href={`/order/dispute/${id}`} block>
                بررسی اختلاف وزن
              </LinkButton>
            </Surface>
          ) : null}

          {order.courier ? (
            <section className={styles.section} aria-label="سفیر">
              <CourierRow orderId={id} courier={order.courier} closed={chatClosed} />
            </section>
          ) : null}

          <Surface tone={paid ? 'default' : 'amber'} padded className={styles.fare}>
            <span>
              <b>کرایه</b>
              <span className={styles.fareWho}>{paymentLine(order)}</span>
            </span>
            {fare != null ? <Money amount={fare} size="lg" /> : <span>—</span>}
          </Surface>

          <SenderPayment order={order} />

          <section className={styles.section} aria-label="مبدأ و مقصد">
            <RouteLine
              origin={{ label: faAddress(order.originAddress) }}
              destination={{ label: faAddress(order.destinationAddress) }}
            />
          </section>

          <section className={styles.section} aria-label="بسته و گیرنده">
            <PackageCard description={order.parcelDescription} weightKg={order.declaredWeightKg} />
            {order.recipient || order.recipientName ? (
              <PartyCard
                title="گیرنده"
                party={{
                  name: order.recipient?.name || order.recipientName || '',
                  phone: order.recipient?.phone || order.recipientPhone || undefined,
                }}
              />
            ) : null}
          </section>

          <div className={styles.links}>
            <LinkButton href={`/customer/orders/${id}`} variant="ghost">
              جزئیات سفارش
              <ChevronRightIcon size={18} />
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
            onCancelled={() => router.replace(`/customer/orders/${id}`)}
          />
        </div>
      </BottomSheet>
    </div>
  );
}
