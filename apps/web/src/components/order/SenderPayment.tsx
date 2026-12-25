'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Money } from '@/components/ui/money';
import { apiFetch, errorMessage, isApiError } from '@/lib/http/api';
import { rememberPaymentOrder } from '@/lib/payments/pending-order';
import {
  amountStillDue,
  needsOnlinePayAfterAccept,
  needsPaymentChoice,
} from '@/lib/payments/labels';
import { PAYMENT_CHECK_PENDING } from '@/lib/payments/verify-callback';
import styles from './order.module.css';

type PayOrder = {
  id: string;
  status?: string | null;
  paymentMethod?: string | null;
  paymentStatus?: string | null;
  paidBy?: string | null;
  quotedPrice?: number | null;
  finalPrice?: number | null;
  amountDue?: number | null;
  paidAmount?: number | null;
  cashCollected?: number | null;
};

type Method = 'online' | 'cash';

/**
 * The sender's payment panel: what is due, how to pay, and what happens when the gateway
 * has not answered yet. Wallet payment is shown as unavailable.
 */
export function SenderPayment({ order }: { order: PayOrder }) {
  const queryClient = useQueryClient();
  const [method, setMethod] = useState<Method>('online');
  const [error, setError] = useState<{ message: string; pending: boolean } | null>(null);
  const [busy, setBusy] = useState<Method | null>(null);

  const due = amountStillDue(order);
  const paid = order.paymentStatus === 'paid' || order.paymentStatus === 'verified';
  const choice = needsPaymentChoice(order);
  const online = needsOnlinePayAfterAccept(order);
  const chosenCash = order.paymentMethod === 'cash' && !paid && order.paidBy !== 'recipient';
  const awaitingCourier = !paid && order.status === 'placed' && order.paidBy !== 'recipient';
  const payerIsRecipient = order.paidBy === 'recipient';
  const cancelled = order.status === 'cancelled';

  const recheck = () => {
    setError(null);
    void queryClient.invalidateQueries({ queryKey: ['order', order.id] });
  };

  // Some paid orders carry no paidAmount; "paid 0" would be wrong, so fall back to the fare.
  const receipt = order.paidAmount || order.finalPrice || order.quotedPrice || 0;
  // Nothing to pay and no receipt to show: a "0 left to pay" panel says nothing.
  if (cancelled || (paid ? receipt <= 0 : due <= 0)) return null;

  // The gateway answer is still unknown: no cash, no new payment, only wait and check again.
  if (error?.pending) {
    return (
      <section className={styles.pay} aria-label="پرداخت">
        <div className={styles.payDue}>
          <span className={styles.kicker}>در انتظار تأیید پرداخت</span>
          <Money amount={due} size="md" due animate />
        </div>
        <p className={styles.payNote + ' is-error'} role="alert">
          {error.message}
        </p>
        <Button variant="outline" block onClick={recheck}>
          بررسی دوباره
        </Button>
      </section>
    );
  }

  const fail = (err: unknown) => {
    const pending = isApiError(err) && err.code === PAYMENT_CHECK_PENDING;
    setError({ message: errorMessage(err), pending });
  };

  const payOnline = async () => {
    if (busy) return;
    setError(null);
    setBusy('online');
    try {
      const data = await apiFetch<{ paymentUrl?: string }>('/api/payments/zarinpal/request', {
        json: { orderId: order.id },
      });
      if (!data.paymentUrl) throw new Error('اتصال به درگاه ناموفق بود. دوباره تلاش کنید.');
      rememberPaymentOrder(order.id);
      window.location.assign(data.paymentUrl);
    } catch (err) {
      fail(err);
      setBusy(null);
    }
  };

  const payCash = async () => {
    if (busy) return;
    setError(null);
    setBusy('cash');
    try {
      await apiFetch(`/api/orders/${order.id}/payment`, { json: { paymentMethod: 'cash' } });
      await queryClient.invalidateQueries({ queryKey: ['order', order.id] });
    } catch (err) {
      fail(err);
    } finally {
      setBusy(null);
    }
  };

  const errorNote = error ? (
    <div className={styles.payNote + ' is-error'} role="alert">
      <span>{error.message}</span>
      {error.pending ? (
        <Button size="sm" variant="outline" className={styles.errorAction} onClick={recheck}>
          بررسی دوباره
        </Button>
      ) : null}
    </div>
  ) : null;

  return (
    <section className={styles.pay} aria-label="پرداخت">
      <div className={styles.payDue}>
        <span className={styles.kicker}>{paid ? 'پرداخت شده' : payerIsRecipient ? 'پرداخت با گیرنده' : 'باقی‌مانده برای پرداخت'}</span>
        <Money amount={paid ? receipt : due} size="lg" due={!paid} animate />
      </div>

      {order.finalPrice && order.quotedPrice && order.finalPrice > order.quotedPrice && !paid ? (
        <p className={styles.payNote + ' is-warn'}>
          بعد از اصلاح وزن، کرایه افزایش یافت. مبلغ باقی‌مانده همین است.
        </p>
      ) : null}

      {awaitingCourier ? (
        <p className={styles.payNote}>بعد از اینکه سفیر سفارش را پذیرفت، روش پرداخت را انتخاب می‌کنید.</p>
      ) : null}

      {choice ? (
        <>
          <p className={styles.payNote}>سفیر سفارش را پذیرفت. روش پرداخت را انتخاب کنید.</p>
          <div role="radiogroup" aria-label="روش پرداخت" className={styles.options}>
            <button
              type="button"
              role="radio"
              aria-checked={method === 'online'}
              className={`${styles.option}${method === 'online' ? ' is-on' : ''}`}
              onClick={() => setMethod('online')}
              disabled={busy !== null}
            >
              <span className={styles.optionMark} aria-hidden="true" />
              <span className={styles.optionCopy}>
                <span className={styles.optionTitle}>پرداخت آنلاین</span>
                <span className={styles.optionSub}>با درگاه پرداخت امن</span>
              </span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={method === 'cash'}
              className={`${styles.option}${method === 'cash' ? ' is-on' : ''}`}
              onClick={() => setMethod('cash')}
              disabled={busy !== null}
            >
              <span className={styles.optionMark} aria-hidden="true" />
              <span className={styles.optionCopy}>
                <span className={styles.optionTitle}>نقدی به سفیر</span>
                <span className={styles.optionSub}>هنگام تحویل بار</span>
              </span>
            </button>
            <button type="button" role="radio" aria-checked={false} className={styles.option} disabled>
              <span className={styles.optionMark} aria-hidden="true" />
              <span className={styles.optionCopy}>
                <span className={styles.optionTitle}>کیف پول</span>
                <span className={styles.optionSub}>فعلاً در دسترس نیست</span>
              </span>
            </button>
          </div>
          {errorNote}
          {method === 'online' ? (
            <Button size="lg" block loading={busy === 'online'} disabled={busy !== null && busy !== 'online'} onClick={() => void payOnline()}>
              پرداخت آنلاین
            </Button>
          ) : (
            <Button size="lg" block loading={busy === 'cash'} disabled={busy !== null && busy !== 'cash'} onClick={() => void payCash()}>
              ثبت پرداخت نقدی
            </Button>
          )}
        </>
      ) : null}

      {online && !choice ? (
        <>
          <p className={styles.payNote}>پرداخت آنلاین این سفارش هنوز انجام نشده است.</p>
          {errorNote}
          <Button size="lg" block loading={busy === 'online'} disabled={busy !== null && busy !== 'online'} onClick={() => void payOnline()}>
            پرداخت آنلاین
          </Button>
        </>
      ) : null}

      {chosenCash && !paid ? (
        <p className={styles.payNote}>مبلغ را هنگام تحویل بار نقداً به سفیر بدهید.</p>
      ) : null}

      {!choice && !online && !chosenCash && errorNote ? errorNote : null}
    </section>
  );
}
