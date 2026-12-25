'use client';

import type { ReactNode } from 'react';
import { toPersianDigits } from '@barrow/types';
import { Badge, Button, DateText, ListRow, Money, RouteLine, StatusBadge, VehicleIcon } from '@/components/ui';
import { CashIcon, MessageIcon, PhoneIcon, UserIcon } from '@/components/icons/v2';
import { DEST_MATCH_M } from '@/lib/courier/radar';
import { fareOf, formatKm, type CourierOrder } from '@/lib/courier/orders';
import { courierPaymentLabel } from '@/lib/payments/labels';
import { faAddress, shortAddress } from '@/lib/format/address';
import type { GeoStatus } from '@/lib/geo/location';
import { telHref } from '@/lib/orders/contact';
import s from './live.module.css';

export function weightFa(kg?: number): string {
  return kg === undefined ? '—' : `${toPersianDigits(kg)} کیلو`;
}

/** Under 50 m the straight-line distance means nothing: the courier is there. */
export function pickupText(meters?: number | null): string {
  return typeof meters === 'number' && meters < 50 ? 'کنار شما' : `${formatKm(meters)} تا مبدأ`;
}

/** Why the courier cannot go online, and what to do. Shown after a refusal only. */
export function LocationNotice({ status, onRetry }: { status: GeoStatus; onRetry: () => void }) {
  return (
    <div className={s.notice} role="alert">
      <p>
        {status === 'unavailable'
          ? 'موقعیت شما پیدا نشد. GPS گوشی را روشن کنید و به فضای باز بروید.'
          : 'برای آنلاین شدن، دسترسی موقعیت لازم است. از نشان قفل کنار نشانی صفحه، «موقعیت مکانی» را مجاز کنید.'}
      </p>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        بررسی دوباره
      </Button>
    </div>
  );
}

/** An open order as the courier weighs it: fare first, then distances, weight and route. */
export function OfferDetails({ order, inCard }: { order: CourierOrder; inCard?: boolean }) {
  const onMyWay = typeof order.destMatchM === 'number' && order.destMatchM <= DEST_MATCH_M;
  return (
    <div>
      <div className={s.offerHead}>
        <div>
          <p className={s.label}>کرایه</p>
          <Money amount={fareOf(order)} size="xl" />
        </div>
        <VehicleIcon tier={order.tier} size={62} />
      </div>
      <div className={`${s.badges} ${inCard ? s.badgesCard : ''}`}>
        {typeof order.pickupDistanceM === 'number' ? (
          <Badge tone="ink">{pickupText(order.pickupDistanceM)}</Badge>
        ) : null}
        {order.walkingDistanceM ? <Badge tone="blue">مسیر {formatKm(order.walkingDistanceM)}</Badge> : null}
        <Badge tone="amber">{weightFa(order.declaredWeightKg)}</Badge>
        {onMyWay ? <Badge tone="green">هم‌مسیر مقصد شما</Badge> : null}
      </div>
      <RouteLine origin={{ label: faAddress(order.originAddress) }} destination={{ label: faAddress(order.destinationAddress) }} />
      <p className={s.payLine}>
        <CashIcon size={21} />
        <span>{courierPaymentLabel(order)}</span>
      </p>
    </div>
  );
}

/** One of the courier's own orders, linking to it. */
export function OrderRow({ order }: { order: CourierOrder }) {
  return (
    <ListRow
      href={`/courier/orders/${order.id}`}
      leading={<VehicleIcon tier={order.tier} size={44} />}
      title={shortAddress(order.destinationAddress)}
      subtitle={
        <>
          <DateText value={order.createdAt} />، از {shortAddress(order.originAddress)}
        </>
      }
      trailing={
        <>
          <Money amount={fareOf(order)} size="sm" />
          <StatusBadge status={order.status} />
        </>
      }
      chevron={false}
    />
  );
}

/** The person to meet at this step, with call and chat. Chat is always with the sender. */
export function PersonRow({
  name,
  role,
  phone,
  onChat,
  chatIsSender,
}: {
  name: string;
  role: 'فرستنده' | 'گیرنده';
  phone?: string;
  onChat: () => void;
  chatIsSender: boolean;
}) {
  const href = telHref(phone);
  return (
    <div className={`ui-row ${s.person}`}>
      <span className="ui-row-icon" aria-hidden="true">
        <UserIcon size={23} />
      </span>
      <span className="ui-row-main">
        <span className="ui-row-title">{name}</span>
        <span className="ui-row-sub">{chatIsSender ? role : `${role}، پیام به فرستنده می‌رود`}</span>
      </span>
      <button
        type="button"
        className="ui-iconbtn ui-iconbtn--tint"
        aria-label={chatIsSender ? 'گفتگو با فرستنده' : 'پیام به فرستنده'}
        onClick={onChat}
      >
        <MessageIcon size={23} />
      </button>
      {href ? (
        <a href={href} className="ui-iconbtn ui-iconbtn--tint" aria-label={`تماس با ${role}`} data-no-transition="true">
          <PhoneIcon size={23} />
        </a>
      ) : (
        <button type="button" className="ui-iconbtn ui-iconbtn--tint" aria-label="شماره‌ای ثبت نشده" disabled>
          <PhoneIcon size={23} />
        </button>
      )}
    </div>
  );
}

/** Peach block: cash to take. */
export function CashBlock({
  title,
  amount,
  big,
  children,
}: {
  title: string;
  amount: number | null;
  /** Delivery screen: the amount on its own line at 44. */
  big?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={`${s.cash} ${big ? s.cashBig : ''}`}>
      <p className={s.cashTitle}>{title}</p>
      <Money amount={amount} size={big ? 'xl' : 'lg'} />
      {children ? <div className={s.cashNote}>{children}</div> : null}
    </div>
  );
}
