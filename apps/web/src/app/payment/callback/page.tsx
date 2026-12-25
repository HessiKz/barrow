'use client';

import { Suspense, useEffect, useState } from 'react';
import { toPersianDigits } from '@barrow/types';
import { Button, LinkButton, RouteLoader, SkyField, SuccessCheck } from '@/components/ui';
import { apiFetch } from '@/lib/http/api';
import { recallPaymentOrder } from '@/lib/payments/pending-order';
import {
  paymentRecheckDelay,
  verifyPaymentCallback,
  type CallbackResult,
  type VerifyResult,
} from '@/lib/payments/verify-callback';
import { useSearchParams } from '@/lib/motion/navigation';
import styles from './callback.module.css';

function CallbackContent() {
  const params = useSearchParams();
  const authority = params.get('Authority');
  const statusParam = params.get('Status');

  const [result, setResult] = useState<CallbackResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [giveUp, setGiveUp] = useState(false);
  const [remembered, setRemembered] = useState<string | null>(null);

  useEffect(() => {
    setRemembered(recallPaymentOrder());
  }, []);

  // Check the gateway answer. While it is pending, check again by itself, then stop and point at the order.
  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    void verifyPaymentCallback({
      authority,
      status: statusParam,
      verify: (auth, st) =>
        apiFetch<VerifyResult>(`/api/payments/zarinpal/verify?Authority=${encodeURIComponent(auth)}&Status=${encodeURIComponent(st)}`),
    }).then((next) => {
      if (cancelled) return;
      setResult(next);
      if (next.kind !== 'pending') return;
      const delay = paymentRecheckDelay(attempt);
      if (delay === null) setGiveUp(true);
      else timer = window.setTimeout(() => setAttempt((n) => n + 1), delay);
    });
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [authority, statusParam, attempt]);

  const orderId = result?.orderId || remembered;
  const orderHref = orderId ? `/order/track/${orderId}` : '/customer/orders';

  const restart = () => {
    setGiveUp(false);
    setAttempt(0);
    setResult(null);
  };

  const nightResult = result?.kind === 'cancelled' || result?.kind === 'failed';

  return (
    <main className={styles.page} dir="rtl">
      {!result ? (
        <RouteLoader label="در حال بررسی پرداخت…" />
      ) : result.kind === 'success' ? (
        <>
          <SkyField
            barTitle="پرداخت"
            title="پرداخت موفق"
            titleSize={28}
            height={300}
            scene={undefined}
          >
            <SuccessCheck label="پرداخت موفق بود" size={112} />
          </SkyField>
          <section className={styles.card} aria-live="polite">
            {result.refId ? <p className={styles.ref}>کد پیگیری: {toPersianDigits(result.refId)}</p> : null}
            <p className={styles.text}>{result.message || 'پرداخت شما ثبت شد.'}</p>
            <div className={styles.actions}>
              <LinkButton href={orderHref} size="lg" block>
                {orderId ? 'پیگیری سفارش' : 'سفارش‌های من'}
              </LinkButton>
            </div>
          </section>
        </>
      ) : nightResult ? (
        <>
          <SkyField barTitle="پرداخت" tone="night" title={result.kind === 'cancelled' ? 'پرداخت لغو شد' : 'پرداخت ناموفق'} titleSize={28} height={260} />
          <section className={styles.card} aria-live="polite">
            <p className={styles.text}>
              {result.message ||
                (result.kind === 'cancelled' ? 'پرداخت انجام نشد و مبلغی کسر نشد.' : 'پرداخت انجام نشد. از صفحه سفارش دوباره تلاش کنید.')}
            </p>
            <div className={styles.actions}>
              <LinkButton href={orderHref} size="lg" block>
                {result.kind === 'cancelled' ? (orderId ? 'بازگشت به سفارش' : 'سفارش‌های من') : 'تلاش دوباره از صفحه سفارش'}
              </LinkButton>
            </div>
          </section>
        </>
      ) : giveUp ? (
        <>
          <SkyField barTitle="پرداخت" title="هنوز نتیجه‌ای نرسیده است" titleSize={28} height={260} />
          <section className={styles.card} aria-live="polite">
            <p className={styles.text}>پرداخت شما ممکن است ثبت شده باشد. وضعیت سفارش را ببینید. دوباره پرداخت نکنید.</p>
            <div className={styles.actions}>
              <LinkButton href={orderHref} size="lg" block>
                وضعیت سفارش
              </LinkButton>
              <Button variant="ghost" block onClick={restart}>
                بررسی دوباره
              </Button>
            </div>
          </section>
        </>
      ) : (
        <>
          <SkyField barTitle="پرداخت" title="در حال بررسی پرداخت" titleSize={28} height={260} />
          <section className={styles.card} aria-live="polite">
            <p className={styles.text}>
              {result.message || 'نتیجه از درگاه هنوز نرسیده است.'} این صفحه خودش دوباره بررسی می‌کند. لطفاً دوباره پرداخت نکنید.
            </p>
            <div className={styles.loader}>
              <RouteLoader label="در انتظار نتیجهٔ درگاه…" />
            </div>
            <div className={styles.actions}>
              <LinkButton href={orderHref} variant="ghost" block>
                وضعیت سفارش
              </LinkButton>
            </div>
          </section>
        </>
      )}
    </main>
  );
}

export default function PaymentCallbackPage() {
  return (
    <Suspense>
      <CallbackContent />
    </Suspense>
  );
}
