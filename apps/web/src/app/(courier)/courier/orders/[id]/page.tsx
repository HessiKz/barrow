'use client';

import { use, useMemo, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Map, { type MapMarker } from '@/components/shared/MapView';
import { NavAppButtons } from '@/components/courier/NavAppButtons';
import { OrderChatPopup } from '@/components/order/OrderChat';
import {
  Bill,
  BillList,
  BillSection,
  BillTotal,
  Button,
  ConfirmDialog,
  ErrorState,
  HoldButton,
  LinkButton,
  ListRow,
  Money,
  PageHeader,
  Road,
  RouteLine,
  Sheet,
  SkeletonPage,
  SkyField,
  StickyAction,
  Surface,
  toast,
  VehicleIcon,
} from '@/components/ui';
import { ArrowRightIcon, CheckIcon, NavigationIcon, PackageIcon, SupportIcon, WeightIcon } from '@/components/icons/v2';
import { CashBlock, OfferDetails, PersonRow, weightFa } from '@/components/courier/live/parts';
import s from '@/components/courier/live/live.module.css';
import { useCourierOffer } from '@/components/courier/offer/api';
import { useRouter } from '@/lib/motion/navigation';
import { useMe } from '@/lib/auth/me';
import { apiFetch, errorMessage, isApiError } from '@/lib/http/api';
import {
  canCourierReportWeight,
  courierNavTarget,
  isCourierActiveStatus,
  paymentView,
  type PaymentView,
} from '@/lib/courier/active-order';
import { useCourierPosition } from '@/lib/courier/position';
import { cancelVerdict, type RecheckAnswer } from '@/lib/courier/cancel-verdict';
import { COURIER_ORDERS_KEY, fareOf, formatKm, useAcceptOrder, useCourierOrder, type CourierOrder } from '@/lib/courier/orders';
import { formatOrderNumber } from '@/lib/orders/contact';
import { faAddress } from '@/lib/format/address';

const PROGRESS: Record<string, number> = { matched: 0.12, picked_up: 0.42, weight_dispute_pending: 0.42, in_transit: 0.75 };

const RECHECKS = 3;
const RECHECK_GAP_MS = 2000;

/** Up to three looks at the order, 2 s apart, until one of them settles whether the cancel went through. */
async function recheckCancel(id: string, courierIdAtPress: string | null): Promise<{ released: boolean } | null> {
  for (let i = 0; i < RECHECKS; i += 1) {
    if (i > 0) await new Promise((resolve) => setTimeout(resolve, RECHECK_GAP_MS));
    let answer: RecheckAnswer;
    try {
      const fresh = await apiFetch<{ status: string; courierId?: string | null }>(`/api/orders/${id}`);
      answer = { kind: 'order', status: fresh.status, courierId: fresh.courierId };
    } catch (e) {
      answer = isApiError(e) && (e.status === 403 || e.status === 404) ? { kind: 'gone' } : { kind: 'inconclusive' };
    }
    const verdict = cancelVerdict(answer, courierIdAtPress);
    if (verdict) return verdict;
  }
  return null;
}

const PAYMENT: Record<PaymentView, string> = {
  paid_online: 'آنلاین پرداخت شده؛ نقد نگیرید',
  extra_cash: 'بخشی آنلاین پرداخت شده؛ مابقی نقد',
  cash: 'نقدی هنگام تحویل',
  online_unpaid: 'آنلاین، هنوز پرداخت نشده',
  unpaid: 'روش پرداخت انتخاب نشده',
};

export default function CourierOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const order = useCourierOrder(id);
  const { data: me } = useMe();

  if (order.error && !order.data) {
    const forbidden = isApiError(order.error) && order.error.status === 403;
    return (
      <div className={s.screen}>
        <PageHeader title="سفارش" backHref="/courier" />
        <ErrorState
          error={order.error}
          title={forbidden ? 'این سفارش برای شما نیست' : undefined}
          description={forbidden ? 'سفیر دیگری آن را گرفته یا با وسیلهٔ فعال شما جور نیست.' : undefined}
          onRetry={forbidden ? undefined : () => void order.refetch()}
          action={<LinkButton href="/courier/radar">سفارش‌یاب</LinkButton>}
        />
      </div>
    );
  }
  if (!order.data || !me) return <SkeletonPage />;
  return <OrderScreen order={order.data} mine={order.data.courierId === me.id || Boolean(me.isAdmin)} />;
}

function OrderScreen({ order, mine }: { order: CourierOrder; mine: boolean }) {
  const { id, status } = order;
  const router = useRouter();
  const qc = useQueryClient();
  const [chat, setChat] = useState(false);
  const [navigating, setNavigating] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const active = isCourierActiveStatus(status);
  const target = courierNavTarget(status);
  const toOrigin = target === 'origin';

  const route = useQuery({
    queryKey: ['route', order.originLat, order.originLng, order.destLat, order.destLng],
    staleTime: Infinity,
    queryFn: () =>
      apiFetch<{ coords?: [number, number][] }>(
        `/api/maps/direction?originLat=${order.originLat}&originLng=${order.originLng}&destLat=${order.destLat}&destLng=${order.destLng}`,
      ),
  });
  const position = useCourierPosition();
  const stops = useMemo<MapMarker[]>(
    () => [
      { lat: order.originLat, lng: order.originLng, label: 'مبدأ', icon: 'start' },
      { lat: order.destLat, lng: order.destLng, label: 'مقصد', icon: 'end' },
    ],
    [order.originLat, order.originLng, order.destLat, order.destLng],
  );
  const markers = useMemo<MapMarker[]>(
    () => (position ? [...stops, { id: 'me', ...position, icon: 'courier', tier: order.tier, label: 'شما' }] : stops),
    [stops, position, order.tier],
  );
  // Framed on the route only, so the camera does not chase every GPS fix.
  const fitPoints = useMemo<[number, number][]>(() => stops.map((m) => [m.lat, m.lng]), [stops]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['order', id] });
    void qc.invalidateQueries({ queryKey: COURIER_ORDERS_KEY });
  };
  const advance = useMutation({
    mutationFn: (next: 'picked_up' | 'in_transit') => apiFetch(`/api/orders/${id}/status`, { json: { status: next } }),
    onSuccess: (_d, next) => toast.success(next === 'picked_up' ? 'تحویل گرفتن بار ثبت شد' : 'حرکت به مقصد ثبت شد'),
    onError: (e) => {
      setAttempt((n) => n + 1);
      toast.error(
        isApiError(e) && e.status === 409 ? 'وضعیت سفارش تغییر کرده است. دوباره نگاه کنید.' : errorMessage(e),
      );
    },
    onSettled: refresh,
  });
  // With dispatch on, giving up before pickup hands the order to another courier.
  const mode = useCourierOffer(status === 'matched').data?.mode;
  const handsBack = status === 'matched' && mode === 'on';
  const cancel = useMutation({
    // The courier the order had when the button was pressed; passed in, so a refetch cannot change it.
    mutationFn: async (courierIdAtPress: string | null) => {
      try {
        return await apiFetch<{ released?: boolean }>(`/api/orders/${id}/status`, { json: { status: 'cancelled' } });
      } catch (e) {
        // No answer (timeout, network): the server may have cancelled it anyway. Look before showing a failure.
        if (!isApiError(e) || e.status !== 0) throw e;
        const verdict = await recheckCancel(id, courierIdAtPress);
        if (verdict) return verdict;
        throw e;
      }
    },
    onSuccess: (res) => {
      toast.success(res.released ? 'سفارش پس داده شد' : 'سفارش لغو شد');
      router.replace('/courier');
    },
    onError: (e) => toast.error(errorMessage(e)),
    onSettled: () => {
      setCancelling(false);
      refresh();
    },
  });
  const accept = useAcceptOrder(() => refresh());

  const map = (
    <div className={s.tripMap}>
      <Map
        markers={markers}
        fitPoints={fitPoints}
        polyline={route.data?.coords}
        insets={{ top: 36, right: 16, bottom: 44, left: 16 }}
        maxFitZoom={16}
        showRouteChip={false}
        showTraffic
      />
    </div>
  );

  // An open offer opened from a link or a notification.
  if (status === 'placed') {
    return (
      <div className={s.screen}>
        <PageHeader title={`سفارش ${formatOrderNumber(order.orderNumber)}`} backHref="/courier" />
        {map}
        <div className={s.tripSheet}>
          <OfferDetails order={order} />
        </div>
        <StickyAction>
          {accept.isError ? (
            <p className={s.error} role="alert">
              {errorMessage(accept.error)}
            </p>
          ) : null}
          <Button size="lg" block loading={accept.isPending} icon={<CheckIcon size={24} />} onClick={() => accept.mutate(id)}>
            قبول سفارش
          </Button>
        </StickyAction>
      </div>
    );
  }

  if (!active) {
    return <Finished order={order} mine={mine} />;
  }

  const sender = order.sender?.name || 'فرستنده';
  const recipient = order.recipient?.name || order.recipientName || 'گیرنده';
  const HEADLINE: Record<string, [string, string]> = {
    matched: ['به مبدأ بروید', `بار را از ${sender} بگیرید`],
    picked_up: ['بار دست شماست', 'وقتی راه افتادید، حرکت را ثبت کنید'],
    weight_dispute_pending: ['منتظر تصمیم فرستنده', 'تا پاسخ نیاید، سفر جلو نمی‌رود'],
    in_transit: ['به مقصد بروید', `بار را به ${recipient} بدهید`],
  };
  const [title, hint] = HEADLINE[status] ?? ['سفارش', ''];
  const atSender = toOrigin || status === 'weight_dispute_pending';
  const dispute = order.dispute;

  // The sender is only met at pickup, so cash owed by the sender is said here.
  const view = paymentView(order);
  const cashDue = order.amountDue || fareOf(order);
  const recipientPays = order.paidBy === 'recipient';
  let money: ReactNode = null;
  if ((status === 'matched' || status === 'picked_up') && view !== 'paid_online') {
    money = recipientPays ? (
      <p className={s.note}>کرایه را گیرنده هنگام تحویل می‌دهد. از فرستنده پول نگیرید.</p>
    ) : (
      <CashBlock
        title={view === 'cash' || view === 'extra_cash' ? 'از فرستنده نقد بگیرید' : 'اگر آنلاین پرداخت نکرد، نقد بگیرید'}
        amount={cashDue}
      >
        {status === 'matched' && !dispute ? (
          <p>اول وزن را ببینید. اگر فرق داشت، وزن تازه را ثبت کنید و مبلغ تازه را بگیرید.</p>
        ) : status === 'picked_up' ? (
          <p>اگر هنوز نگرفته‌اید، پیش از دور شدن از فرستنده بگیرید.</p>
        ) : null}
      </CashBlock>
    );
  } else if (status === 'in_transit') {
    money =
      view === 'paid_online' ? (
        <p className={s.note}>{PAYMENT.paid_online}</p>
      ) : (
        <CashBlock
          title={recipientPays ? 'از گیرنده نقد بگیرید' : 'کرایهٔ نقدی، با فرستنده'}
          amount={cashDue}
        >
          {view === 'online_unpaid' ? <p>اگر آنلاین پرداخت شود، نقد نگیرید.</p> : null}
        </CashBlock>
      );
  }

  let primary: ReactNode = null;
  if (status === 'matched' || status === 'picked_up') {
    const next = status === 'matched' ? 'picked_up' : 'in_transit';
    primary = (
      <>
        <HoldButton
          key={`${next}-${attempt}`}
          label={status === 'matched' ? 'بار را تحویل گرفتم' : 'حرکت به مقصد'}
          holdingLabel="نگه دارید…"
          doneLabel="در حال ثبت…"
          disabled={advance.isPending}
          onConfirm={() => advance.mutate(next)}
        />
        <p className={`${s.note} ${s.hint}`}>برای ثبت، دکمه را نگه دارید.</p>
      </>
    );
  } else if (status === 'in_transit') {
    primary = (
      <LinkButton href={`/courier/orders/${id}/deliver`} size="lg" block icon={<PackageIcon size={24} />}>
        رسیدم، تحویل بار
      </LinkButton>
    );
  }

  return (
    <div className={s.screen}>
      <SkyField mark={false} className={s.tripHead}>
        <div className={s.headRow} aria-live="polite">
          <div>
            <h1 className="is-23">{title}</h1>
            <p>{hint}</p>
          </div>
          <Button variant="white" icon={<NavigationIcon size={20} />} onClick={() => setNavigating(true)}>
            مسیریابی
          </Button>
        </div>
      </SkyField>
      <div className={s.tripStage}>
        {map}
        <button type="button" className={`ui-iconbtn ui-iconbtn--float ${s.tripBack}`} aria-label="بازگشت" onClick={() => router.push('/courier')}>
          <ArrowRightIcon size={24} />
        </button>
      </div>

      <div className={s.tripSheet}>
        <Road
          progress={PROGRESS[status] ?? 0}
          tier={order.tier}
          size={50}
          onWhite
          moving={status !== 'weight_dispute_pending'}
        />

        <div className={s.target}>
          <p className={s.label}>{toOrigin ? 'مبدأ' : 'مقصد'}</p>
          <p className={s.address}>{faAddress(toOrigin ? order.originAddress : order.destinationAddress)}</p>
        </div>

        <PersonRow
          name={atSender ? sender : recipient}
          role={atSender ? 'فرستنده' : 'گیرنده'}
          phone={(atSender ? order.sender : order.recipient)?.phone}
          chatIsSender={atSender}
          onChat={() => setChat(true)}
        />

        {status === 'weight_dispute_pending' && dispute ? (
          <CashBlock title={`وزن ثبت‌شده ${weightFa(dispute.flaggedWeightKg)}، قیمت تازه`} amount={dispute.revisedPrice}>
            <p>
              قیمت قبلی: <Money amount={dispute.originalPrice} size="sm" />
            </p>
          </CashBlock>
        ) : null}
        {dispute?.customerDecision === 'accepted' ? (
          <p className={s.paid} role="status">
            فرستنده قیمت تازه را پذیرفت: <Money amount={dispute.revisedPrice} />
          </p>
        ) : null}

        {money}

        <Surface>
          <ListRow
            icon={<PackageIcon size={23} />}
            title={order.parcelDescription?.trim() || 'بدون توضیح'}
            subtitle={`${weightFa(order.declaredWeightKg)}${order.walkingDistanceM ? `، مسیر ${formatKm(order.walkingDistanceM)}` : ''}`}
            wrap
          />
          <div className={`${s.kv} ${s.inset}`}>
            <span>کرایه</span>
            <span>
              <Money amount={fareOf(order)} />
            </span>
          </div>
          <div className={`${s.kv} ${s.inset}`}>
            <span>پرداخت</span>
            <span>{PAYMENT[view]}</span>
          </div>
          <div className={`${s.kv} ${s.inset}`}>
            <span>{toOrigin ? 'مقصد' : 'مبدأ'}</span>
            <span>{faAddress(toOrigin ? order.destinationAddress : order.originAddress)}</span>
          </div>
        </Surface>

        <div>
          {canCourierReportWeight(status) && !dispute ? (
            <ListRow href={`/courier/orders/${id}/dispute`} icon={<WeightIcon size={23} />} title="وزن بار فرق دارد" />
          ) : null}
          <ListRow href="/courier/support" icon={<SupportIcon size={23} />} title="مشکلی پیش آمده؟" />
        </div>
        <Button variant="danger-ghost" block onClick={() => setCancelling(true)}>
          لغو سفارش
        </Button>
      </div>
      {primary ? <StickyAction>{primary}</StickyAction> : null}

      <Sheet open={navigating} onClose={() => setNavigating(false)} title={toOrigin ? 'مسیر تا مبدأ' : 'مسیر تا مقصد'}>
        <NavAppButtons
          lat={toOrigin ? order.originLat : order.destLat}
          lng={toOrigin ? order.originLng : order.destLng}
        />
      </Sheet>
      {chat ? (
        <OrderChatPopup
          orderId={id}
          open={chat}
          onClose={() => setChat(false)}
          title="گفتگو با فرستنده"
          peer={sender}
          photo={order.sender?.photo}
        />
      ) : null}
      <ConfirmDialog
        open={cancelling}
        onClose={() => setCancelling(false)}
        onConfirm={() => cancel.mutate(order.courierId ?? null)}
        loading={cancel.isPending}
        danger
        title={handsBack ? 'این سفارش را پس می‌دهید؟' : 'سفارش لغو شود؟'}
        description={
          handsBack
            ? 'سفارش به سفیر دیگری داده می‌شود. فرستنده لازم نیست دوباره ثبت کند.'
            : 'سفارش برای فرستنده هم لغو می‌شود و باید دوباره ثبت کند. اگر بار دست شماست، اول آن را برگردانید.'
        }
        confirmLabel={handsBack ? 'پس می‌دهم' : 'لغو سفارش'}
        cancelLabel="نه، ادامه می‌دهم"
      />
    </div>
  );
}

/** A delivered or cancelled order, as a bill. */
function Finished({ order, mine }: { order: CourierOrder; mine: boolean }) {
  const cancelled = order.status === 'cancelled';
  return (
    <div className={s.screen}>
      <SkyField
        tone={cancelled ? 'night' : 'day'}
        barTitle="بارنامه"
        barSubtitle={formatOrderNumber(order.orderNumber)}
        backHref="/courier/history"
        title={cancelled ? 'این سفارش لغو شد' : 'بار رسید'}
        titleSize={28}
        height={196}
        sceneAlign="left"
        scene={<VehicleIcon tier={order.tier} size={84} tone={cancelled ? 'night' : 'sky'} load={!cancelled} />}
      />
      <div className={s.body}>
        {cancelled ? <p className={s.note}>{order.cancellationReason || 'دیگر کاری برای این سفارش لازم نیست.'}</p> : null}
        <Bill>
          <BillSection>
            <RouteLine origin={{ label: faAddress(order.originAddress) }} destination={{ label: faAddress(order.destinationAddress) }} />
          </BillSection>
          <BillSection>
            <BillList
              items={[
                { label: 'بار', value: order.parcelDescription?.trim() },
                { label: 'وزن بار', value: weightFa(order.declaredWeightKg) },
                { label: 'مسافت', value: order.walkingDistanceM ? formatKm(order.walkingDistanceM) : undefined },
                ...(!cancelled && mine
                  ? [
                      { label: 'سهم شما', value: <Money amount={order.courierPayout} /> },
                      { label: 'کارمزد بارو', value: <Money amount={order.commissionAmount} /> },
                      { label: 'نقد دریافتی', value: <Money amount={order.cashCollected ?? 0} /> },
                    ]
                  : []),
              ]}
            />
          </BillSection>
          <BillSection>
            <BillTotal title="کرایه">
              <Money amount={fareOf(order)} size="lg" />
            </BillTotal>
          </BillSection>
        </Bill>
      </div>
      <StickyAction>
        <LinkButton href="/courier/radar" size="lg" block>
          سفارش بعدی
        </LinkButton>
      </StickyAction>
    </div>
  );
}
