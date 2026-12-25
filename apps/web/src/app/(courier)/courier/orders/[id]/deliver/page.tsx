'use client';

import { use, useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { OrderChatPopup } from '@/components/order/OrderChat';
import {
  Button,
  ErrorState,
  HoldButton,
  LinkButton,
  ListRow,
  Money,
  PageHeader,
  SkeletonPage,
  SkyField,
  StickyAction,
  SuccessCheck,
  toast,
  VehicleIcon,
} from '@/components/ui';
import { RadarIcon, SupportIcon } from '@/components/icons/v2';
import { CashBlock, PersonRow } from '@/components/courier/live/parts';
import s from '@/components/courier/live/live.module.css';
import { apiFetch, errorMessage, isApiError } from '@/lib/http/api';
import { paymentView } from '@/lib/courier/active-order';
import { COURIER_ORDERS_KEY, fareOf, useCourierOrder, type CourierOrder } from '@/lib/courier/orders';
import { formatOrderNumber } from '@/lib/orders/contact';
import { shortAddress } from '@/lib/format/address';

export default function DeliverPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  // Polled often: the recipient may be paying online while the courier waits.
  const order = useCourierOrder(id, 8_000);

  return (
    <div className={s.screen}>
      {order.data ? (
        <Deliver order={order.data} />
      ) : (
        <>
          <PageHeader title="تحویل بار" backHref={`/courier/orders/${id}`} />
          {order.error ? (
            <ErrorState
              error={order.error}
              onRetry={() => void order.refetch()}
              action={<LinkButton href="/courier">خانه</LinkButton>}
            />
          ) : (
            <SkeletonPage />
          )}
        </>
      )}
    </div>
  );
}

function Deliver({ order }: { order: CourierOrder }) {
  const { id } = order;
  const qc = useQueryClient();
  /** Raised by a `payment_required` answer before the order itself shows it. */
  const [askedCash, setAskedCash] = useState<number | null>(null);
  const [pending, setPending] = useState('');
  const [paidNotice, setPaidNotice] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [collected, setCollected] = useState<number | null>(null);
  const [chat, setChat] = useState(false);

  const refresh = () => {
    for (const key of [['order', id], [...COURIER_ORDERS_KEY], ['courier-stats'], ['courier-bank']]) {
      void qc.invalidateQueries({ queryKey: key });
    }
  };

  const deliver = useMutation({
    mutationFn: (cashCollected: boolean) =>
      apiFetch<{ cashCollected?: number }>(`/api/orders/${id}/status`, {
        json: cashCollected ? { status: 'delivered', cashCollected: true } : { status: 'delivered' },
      }),
    onMutate: () => setPending(''),
    onSuccess: (res) => {
      setCollected(res.cashCollected ?? 0);
      refresh();
    },
    onError: (e) => {
      setAttempt((n) => n + 1);
      if (isApiError(e) && e.code === 'payment_required') {
        setAskedCash(Number(e.data.amountDue) || fareOf(order));
      } else if (isApiError(e) && e.code === 'payment_check_pending') {
        setPending(e.message);
      } else if (isApiError(e) && e.code === 'paid_online') {
        setAskedCash(null);
        setPaidNotice(e.message);
      } else {
        toast.error(errorMessage(e));
      }
      refresh();
    },
  });

  if (order.status === 'delivered' || collected !== null) {
    const cash = collected ?? order.cashCollected ?? 0;
    return (
      <>
        <SkyField className={s.doneField}>
          <div className={s.doneBody} role="status">
            <SuccessCheck size={132} onField />
            <h1>بار رسید</h1>
            <p>سهم شما از این سفر</p>
            <div className={s.doneMoney}>
              <Money amount={order.status === 'delivered' ? order.courierPayout : null} size="xl" animate="in" />
            </div>
            {cash > 0 ? (
              <p className={s.doneCash}>
                نقدی که گرفتید: <Money amount={cash} size="sm" />
              </p>
            ) : null}
          </div>
        </SkyField>
        <div className={s.body}>
          <LinkButton href="/courier/radar" size="lg" block icon={<RadarIcon size={24} />}>
            سفارش بعدی
          </LinkButton>
          <div className={s.links}>
            <LinkButton href={`/courier/orders/${id}`} variant="ghost">
              دیدن بارنامه
            </LinkButton>
            <LinkButton href="/courier/earnings" variant="ghost">
              دیدن درآمد
            </LinkButton>
          </div>
        </div>
      </>
    );
  }

  const recipient = order.recipient?.name || order.recipientName || 'گیرنده';
  const header = (title: string, lead: string) => (
    <SkyField
      barTitle={`سفارش ${formatOrderNumber(order.orderNumber)}`}
      backHref={`/courier/orders/${id}`}
      title={title}
      lead={lead}
      className={s.deliverField}
      sceneAlign="left"
      scene={<VehicleIcon tier={order.tier} size={104} tone="sky" />}
    />
  );

  if (order.status !== 'in_transit') {
    return (
      <>
        {header(
          'الان نمی‌توان تحویل را ثبت کرد',
          order.status === 'cancelled' ? 'این سفارش لغو شده است.' : 'اول مراحل قبلی سفر را در صفحهٔ سفارش ثبت کنید.',
        )}
        <div className={s.body}>
          <LinkButton href={`/courier/orders/${id}`} size="lg" block>
            صفحهٔ سفارش
          </LinkButton>
        </div>
      </>
    );
  }

  const view = paymentView(order);
  const needsCash = askedCash !== null || view === 'cash' || view === 'extra_cash';
  const due = askedCash ?? (order.amountDue || (view === 'paid_online' ? 0 : fareOf(order))) ?? 0;
  const recipientPays = order.paidBy === 'recipient';
  const showCash = needsCash || view === 'online_unpaid' || view === 'unpaid';
  // The sender owes it and no payment is recorded: cash may or may not be in the courier's hand.
  const notPaid = !recipientPays && (view === 'online_unpaid' || view === 'unpaid');

  let money: ReactNode;
  let action: ReactNode;

  if (pending) {
    money = (
      <div className={`${s.cash} ${s.cashBig}`} role="alert">
        <h2>پرداخت آنلاین هنوز مشخص نیست</h2>
        <p>{pending}</p>
        <p className={s.cashNote}>فعلاً پول نقد نگیرید. کمی صبر کنید و دوباره بررسی کنید.</p>
      </div>
    );
    action = (
      <Button
        size="lg"
        block
        loading={deliver.isPending}
        // A cash order would be settled by this request, so it goes back to the deliberate press.
        onClick={() => (view === 'cash' ? setPending('') : deliver.mutate(false))}
      >
        دوباره بررسی کن
      </Button>
    );
  } else if (showCash) {
    money = (
      <CashBlock
        big
        title={
          notPaid
            ? 'فرستنده هنوز پرداخت نکرده'
            : recipientPays
              ? 'از گیرنده نقد بگیرید'
              : view === 'extra_cash'
                ? 'مابه‌التفاوت نقدی، با فرستنده'
                : 'کرایهٔ نقدی، با فرستنده'
        }
        amount={due}
      >
        {notPaid ? (
          <p>اگر پول را نقد از فرستنده گرفته‌اید، دکمه را نگه دارید. از گیرنده پول نخواهید.</p>
        ) : recipientPays ? (
          <>
            {view === 'online_unpaid' ? <p>پرداخت آنلاین هنوز انجام نشده. اگر پرداخت شود، همین صفحه خبر می‌دهد.</p> : null}
            {view === 'unpaid' ? <p>روش پرداخت انتخاب نشده است.</p> : null}
          </>
        ) : (
          <p>اگر هنگام گرفتن بار از فرستنده گرفته‌اید، دوباره نگیرید. از گیرنده پول نخواهید.</p>
        )}
      </CashBlock>
    );
    action = (
      <HoldButton
        key={`cash-${attempt}`}
        label="پول را گرفتم و تحویل دادم"
        holdingLabel="نگه دارید…"
        doneLabel="در حال ثبت…"
        disabled={deliver.isPending}
        onConfirm={() => deliver.mutate(true)}
      />
    );
  } else {
    money = (
      <div className={s.paid}>
        <h2>آنلاین پرداخت شده</h2>
        <p>پول نقد نگیرید.</p>
      </div>
    );
    action = (
      <HoldButton
        key={`paid-${attempt}`}
        label="بار را تحویل دادم"
        holdingLabel="نگه دارید…"
        doneLabel="در حال ثبت…"
        disabled={deliver.isPending}
        onConfirm={() => deliver.mutate(false)}
      />
    );
  }

  return (
    <>
      {header('بار را تحویل دهید', `به ${recipient}، ${shortAddress(order.destinationAddress)}`)}
      <div className={s.body}>
        {paidNotice ? (
          <p className={s.error} role="alert">
            {paidNotice}
          </p>
        ) : null}
        {money}
        <div>
          <PersonRow
            name={recipient}
            role="گیرنده"
            phone={order.recipient?.phone}
            chatIsSender={false}
            onChat={() => setChat(true)}
          />
          <ListRow href="/courier/support" icon={<SupportIcon size={23} />} title="مشکلی پیش آمده؟" />
        </div>
      </div>
      {chat ? (
        <OrderChatPopup
          orderId={id}
          open={chat}
          onClose={() => setChat(false)}
          title="گفتگو با فرستنده"
          peer={order.sender?.name || 'فرستنده'}
          photo={order.sender?.photo}
        />
      ) : null}
      <StickyAction>
        {action}
        {pending ? null : <p className={`${s.note} ${s.hint}`}>برای ثبت، دکمه را نگه دارید.</p>}
      </StickyAction>
    </>
  );
}
