'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toPersianDigits } from '@barrow/types';
import {
  Button,
  ConfirmDialog,
  DateText,
  EmptyState,
  ErrorState,
  LinkButton,
  ListRow,
  Money,
  PageHeader,
  SectionHeading,
  Segmented,
  SkeletonList,
  SkeletonStats,
  SkyField,
  SlabBars,
  StatusBadge,
  toast,
  VehicleIcon,
} from '@/components/ui';
import { BankIcon } from '@/components/icons/v2';
import s from '@/components/courier/live/live.module.css';
import { apiFetch, errorMessage } from '@/lib/http/api';
import { tehranDateKey, tripInPeriod, type EarnTrip } from '@/lib/courier/earnings';
import { useCourierOrders } from '@/lib/courier/orders';
import { formatOrderNumber } from '@/lib/orders/contact';
import { shortAddress } from '@/lib/format/address';

type Period = 'today' | 'week' | 'month' | 'all';

type Stats = {
  completedTrips: number;
  todayTrips: number;
  weekTrips: number;
  monthTrips: number;
  totalEarnings: number;
  todayEarnings: number;
  weekEarnings: number;
  monthEarnings: number;
  walletBalance: number;
  weekDays?: { date: string; trips: number; earnings: number }[];
  trips?: EarnTrip[];
};

type Bank = { cardNumber?: string; sheba?: string; walletBalance?: number };
type Ticket = { id: string; subject: string; status: string; createdAt: string };

/** The subject the API gives the ticket it opens for a payout request. */
const PAYOUT_SUBJECT = 'درخواست تسویه حساب';

/** Saturday first, as `weekDays` comes. */
const DAY_LETTERS = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];

const PERIODS: { value: Period; label: string; title: string }[] = [
  { value: 'today', label: 'امروز', title: 'درآمد امروز' },
  { value: 'week', label: 'هفته', title: 'درآمد این هفته' },
  { value: 'month', label: 'ماه', title: 'درآمد این ماه' },
  { value: 'all', label: 'کل', title: 'درآمد کل' },
];

export default function Earnings() {
  const [period, setPeriod] = useState<Period>('week');
  const stats = useQuery({ queryKey: ['courier-stats'], queryFn: () => apiFetch<Stats>('/api/courier/stats') });
  // Only for the drop-off address of a trip; a trip the list no longer has shows its number.
  const orders = useCourierOrders();
  const data = stats.data;

  const by = data && {
    today: [data.todayEarnings, data.todayTrips],
    week: [data.weekEarnings, data.weekTrips],
    month: [data.monthEarnings, data.monthTrips],
    all: [data.totalEarnings, data.completedTrips],
  };
  const [earned, trips] = by ? by[period] : [0, 0];
  const rows = (data?.trips ?? []).filter((trip) => tripInPeriod(trip, period));
  const today = tehranDateKey(new Date());
  const addressOf = new Map((orders.data ?? []).map((o) => [o.id, o.destinationAddress]));

  if (!data) {
    return (
      <div className={`${s.screen} ${s.screenDock}`}>
        <PageHeader title="درآمد" />
        <div className={s.body}>
          {stats.error ? (
            <ErrorState error={stats.error} onRetry={() => void stats.refetch()} />
          ) : (
            <>
              <SkeletonStats />
              <SkeletonList rows={4} />
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`${s.screen} ${s.screenDock}`}>
      <Wallet balance={data.walletBalance}>
        {data.weekDays?.length ? (
          <div>
            <SectionHeading className={s.weekHead} title="این هفته" action={<Money amount={data.weekEarnings} size="sm" />} />
            <SlabBars
              label="درآمد این هفته"
              format={(v) => `${v.toLocaleString('fa-IR')} تومان`}
              items={data.weekDays.map((d, i) => ({ label: DAY_LETTERS[i] ?? '', value: d.earnings, current: d.date === today }))}
            />
          </div>
        ) : null}

        <div>
          <SectionHeading
            title="سفرها"
            action={
              <LinkButton href="/courier/history" variant="ghost" size="sm">
                همه
              </LinkButton>
            }
          />
          <Segmented label="بازهٔ درآمد" value={period} onChange={setPeriod} options={PERIODS} />
          <div className={s.kv}>
            <span>{PERIODS.find((p) => p.value === period)?.title}</span>
            <span>
              <Money amount={earned} animate />، {toPersianDigits(trips)} سفر
            </span>
          </div>
          {rows.length === 0 ? (
            <EmptyState
              compact
              title="در این بازه سفر تحویل‌شده‌ای نیست"
              description="بعد از تحویل هر سفر، سهم شما اینجا می‌آید."
            />
          ) : (
            <ul key={period} className="ui-stagger">
              {rows.map((trip) => (
                <li key={trip.id}>
                  <ListRow
                    href={`/courier/orders/${trip.id}`}
                    leading={<VehicleIcon tier={trip.tier ?? 'on_foot'} size={40} />}
                    title={shortAddress(addressOf.get(trip.id)) || `سفارش ${formatOrderNumber(trip.orderNumber)}`}
                    subtitle={trip.deliveredAt ? <DateText value={trip.deliveredAt} mode="datetime" /> : undefined}
                    trailing={
                      <>
                        <Money amount={trip.earn} size="sm" />
                        {trip.fare && trip.earn !== undefined && trip.fare !== trip.earn ? (
                          <span className={s.note}>
                            از کرایهٔ <Money amount={trip.fare} size="sm" />
                          </span>
                        ) : null}
                      </>
                    }
                    chevron={false}
                  />
                </li>
              ))}
            </ul>
          )}
          {rows.length > 0 && rows.length < trips ? (
            <p className={s.note}>عدد بالا همهٔ سفرهای این بازه است؛ فهرست فقط آخرین‌ها را نشان می‌دهد.</p>
          ) : null}
        </div>
      </Wallet>
    </div>
  );
}

/** The sky: what the courier can withdraw, or owes, and the payout request. */
function Wallet({ balance, children }: { balance: number; children: React.ReactNode }) {
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const bank = useQuery({ queryKey: ['courier-bank'], queryFn: () => apiFetch<Bank>('/api/courier/bank') });
  const tickets = useQuery({ queryKey: ['tickets'], queryFn: () => apiFetch<Ticket[]>('/api/tickets') });
  const payouts = (Array.isArray(tickets.data) ? tickets.data : []).filter((t) => t.subject === PAYOUT_SUBJECT);
  const open = payouts.find((t) => t.status !== 'closed');
  const hasBank = Boolean(bank.data?.cardNumber && bank.data?.sheba);
  const debt = balance < 0;

  const request = useMutation({
    mutationFn: () => apiFetch('/api/courier/payout', { method: 'POST' }),
    onSuccess: () => toast.success('درخواست تسویه ثبت شد'),
    onSettled: () => {
      setConfirm(false);
      void qc.invalidateQueries({ queryKey: ['tickets'] });
      void qc.invalidateQueries({ queryKey: ['courier-bank'] });
      void qc.invalidateQueries({ queryKey: ['courier-stats'] });
    },
  });

  const failed = bank.error && !bank.data ? bank : tickets.error && !tickets.data ? tickets : null;

  return (
    <>
      <SkyField barTitle="درآمد" className={s.earnField}>
        {debt ? <h2>به بارو بدهکارید</h2> : <p>قابل تسویه</p>}
        <Money amount={Math.abs(balance)} size="xl" />
        {debt || failed || !bank.data || !tickets.data ? null : (
          <div className={s.earnAction}>
            {open ? (
              <p>
                {open.status === 'answered'
                  ? 'پشتیبانی به درخواست تسویه پاسخ داده است. پاسخ را پایین ببینید. تا بسته شدن آن درخواست تازه ثبت نمی‌شود.'
                  : 'یک درخواست تسویه در حال بررسی است. تا بسته شدن آن درخواست تازه ثبت نمی‌شود.'}
              </p>
            ) : !hasBank ? (
              <LinkButton href="/courier/settings/bank" icon={<BankIcon size={20} />}>
                ثبت کارت و شبا برای تسویه
              </LinkButton>
            ) : balance >= 1000 ? (
              <Button icon={<BankIcon size={20} />} loading={request.isPending} onClick={() => setConfirm(true)}>
                درخواست تسویه
              </Button>
            ) : (
              <p>برای تسویه، موجودی باید دست‌کم ۱٬۰۰۰ تومان باشد.</p>
            )}
          </div>
        )}
      </SkyField>

      <div className={s.body}>
        {debt ? (
          <p>
            در سفر نقدی همهٔ کرایه دست شما می‌ماند، پس کارمزد بارو از حسابتان کم می‌شود. درآمد سفرهای آنلاین بعدی اول همین
            بدهی را صاف می‌کند.
          </p>
        ) : null}
        {!debt && failed ? <ErrorState compact error={failed.error} onRetry={() => void failed.refetch()} /> : null}
        {request.isError ? (
          <p className={s.error} role="alert">
            {errorMessage(request.error)}
          </p>
        ) : null}

        {children}

        {payouts.length > 0 || hasBank ? (
          <div>
            {payouts.length > 0 ? <SectionHeading title="درخواست‌های تسویه" /> : null}
            {payouts.slice(0, 3).map((t) => (
              <ListRow
                key={t.id}
                href={`/courier/support/${t.id}`}
                title={<DateText value={t.createdAt} />}
                trailing={<StatusBadge kind="ticket" status={t.status} />}
              />
            ))}
            {hasBank ? (
              <ListRow href="/courier/settings/bank" icon={<BankIcon size={23} />} title="تغییر کارت و شبا" />
            ) : null}
          </div>
        ) : null}
      </div>

      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={() => request.mutate()}
        loading={request.isPending}
        title="تسویهٔ کل موجودی؟"
        description={
          <>
            <Money amount={balance} /> به کارت ثبت‌شده واریز می‌شود، بعد از بررسی پشتیبانی.
          </>
        }
        confirmLabel="درخواست تسویه"
      />
    </>
  );
}
