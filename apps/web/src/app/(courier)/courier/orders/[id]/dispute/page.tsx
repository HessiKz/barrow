'use client';

import { use, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fromPersianDigits, quotePriceFromRule, toPersianDigits } from '@barrow/types';
import {
  Button,
  ErrorState,
  Field,
  Input,
  LinkButton,
  Money,
  PageHeader,
  RouteLoader,
  SkeletonPage,
  SkyField,
  StickyAction,
  SuccessCheck,
  Surface,
  VehicleIcon,
} from '@/components/ui';
import { weightFa } from '@/components/courier/live/parts';
import s from '@/components/courier/live/live.module.css';
import { apiFetch, errorMessage, isApiError } from '@/lib/http/api';
import { canCourierReportWeight } from '@/lib/courier/active-order';
import { COURIER_ORDERS_KEY, fareOf, useCourierOrder, type CourierOrder } from '@/lib/courier/orders';
import { formatOrderNumber } from '@/lib/orders/contact';

export default function DisputePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  // Short poll: the courier is standing next to the sender waiting for an answer.
  const order = useCourierOrder(id, 5_000);

  return (
    <div className={s.screen}>
      {order.data ? (
        <>
          <SkyField
            barTitle="اختلاف وزن"
            barSubtitle={`سفارش ${formatOrderNumber(order.data.orderNumber)}`}
            backHref={`/courier/orders/${id}`}
            height={150}
            sceneAlign="left"
            scene={<VehicleIcon tier={order.data.tier} size={72} tone="sky" />}
          />
          <Dispute order={order.data} />
        </>
      ) : (
        <>
          <PageHeader title="اختلاف وزن" backHref={`/courier/orders/${id}`} />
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

function Dispute({ order }: { order: CourierOrder }) {
  const { id, dispute } = order;
  const qc = useQueryClient();
  const [weight, setWeight] = useState('');
  const back = (label: string, href = `/courier/orders/${id}`) => (
    <StickyAction>
      <LinkButton href={href} size="lg" block>
        {label}
      </LinkButton>
    </StickyAction>
  );

  const pricing = useQuery({
    queryKey: ['pricing', order.tier],
    queryFn: () => apiFetch<Parameters<typeof quotePriceFromRule>[0]>(`/api/orders/pricing?tier=${order.tier}`),
    enabled: !dispute,
  });
  const flagged = Number(weight) || 0;
  const revised =
    pricing.data && flagged > 0 ? quotePriceFromRule(pricing.data, order.walkingDistanceM || 0, flagged) : null;

  const submit = useMutation({
    mutationFn: () => apiFetch(`/api/orders/${id}/dispute`, { json: { flaggedWeightKg: flagged } }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['order', id] });
      void qc.invalidateQueries({ queryKey: COURIER_ORDERS_KEY });
    },
  });

  if (dispute) {
    const pending = dispute.customerDecision === 'pending' && order.status === 'weight_dispute_pending';
    const accepted = dispute.customerDecision === 'accepted';
    return (
      <>
        <div className={s.body}>
          <div className={s.center} role="status" aria-live="polite">
            {pending ? <RouteLoader label="منتظر تصمیم فرستنده…" /> : accepted ? <SuccessCheck /> : null}
            <h2>
              {pending
                ? 'قیمت تازه فرستاده شد'
                : accepted
                  ? 'فرستنده قیمت تازه را پذیرفت'
                  : order.status === 'cancelled'
                    ? 'فرستنده نپذیرفت و سفارش لغو شد'
                    : 'این اختلاف بسته شده است'}
            </h2>
            <p className={s.note}>
              {pending
                ? 'همین صفحه با پاسخ فرستنده به‌روز می‌شود.'
                : accepted
                  ? 'سفر را ادامه دهید.'
                  : 'بار را به فرستنده برگردانید.'}
            </p>
          </div>
          <Surface padded>
            <div className={s.kv}>
              <span>وزن ثبت‌شده</span>
              <span>{weightFa(dispute.flaggedWeightKg)}</span>
            </div>
            <div className={s.kv}>
              <span>قیمت قبلی</span>
              <span>
                <Money amount={dispute.originalPrice} />
              </span>
            </div>
            <div className={s.kv}>
              <span>قیمت تازه</span>
              <span>
                <Money amount={dispute.revisedPrice} />
              </span>
            </div>
          </Surface>
        </div>
        {pending
          ? back('صفحهٔ سفارش')
          : accepted
            ? back('ادامهٔ سفر')
            : back('سفارش بعدی', '/courier/radar')}
      </>
    );
  }

  if (!canCourierReportWeight(order.status)) {
    return (
      <>
        <div className={s.body}>
          <div className={s.center}>
            <h2>در این مرحله نمی‌توان اختلاف وزن ثبت کرد</h2>
          </div>
        </div>
        {back('صفحهٔ سفارش')}
      </>
    );
  }

  const same = flagged === order.declaredWeightKg;
  return (
    <form
      className={s.form}
      onSubmit={(e) => {
        e.preventDefault();
        if (revised !== null && flagged <= 2000 && !same) submit.mutate();
      }}
    >
      <div className={s.body}>
        <Field
          label="وزن واقعی (کیلوگرم)"
          hint={`فرستنده ${weightFa(order.declaredWeightKg)} اعلام کرده است.`}
          error={flagged > 2000 ? 'وزن بیشتر از ۲۰۰۰ کیلو پذیرفته نیست.' : same && flagged > 0 ? 'با وزن اعلام‌شده یکی است.' : undefined}
        >
          <Input
            className={s.weight}
            inputMode="decimal"
            dir="ltr"
            autoComplete="off"
            value={toPersianDigits(weight)}
            onChange={(e) =>
              setWeight(
                fromPersianDigits(e.target.value)
                  .replace(/[٫/]/g, '.')
                  .replace(/[^\d.]/g, '')
                  .slice(0, 6),
              )
            }
          />
        </Field>
        <Surface padded>
          <div className={s.kv}>
            <span>کرایهٔ فعلی</span>
            <span>
              <Money amount={fareOf(order)} />
            </span>
          </div>
          <div className={s.kv}>
            <span>کرایه با وزن تازه</span>
            <span>
              <Money amount={revised} size="lg" />
            </span>
          </div>
        </Surface>
        {pricing.data ? null : pricing.error && !pricing.isFetching ? (
          <div className={s.stack} role="alert">
            <p className={s.error}>قیمت تازه بارگذاری نشد. بدون دیدن آن چیزی فرستاده نمی‌شود.</p>
            <Button type="button" variant="outline" block onClick={() => void pricing.refetch()}>
              تلاش دوباره
            </Button>
          </div>
        ) : (
          <p className={s.note} role="status">
            در حال محاسبهٔ قیمت تازه…
          </p>
        )}
        <p className={s.note}>فرستنده باید قیمت تازه را بپذیرد. اگر رد کند سفارش لغو می‌شود.</p>
        {submit.isError ? (
          <p className={s.error} role="alert">
            {isApiError(submit.error) && submit.error.status === 403
              ? 'این سفارش دیگر به شما اختصاص ندارد.'
              : errorMessage(submit.error)}
          </p>
        ) : null}
      </div>
      <StickyAction>
        <Button type="submit" size="lg" block loading={submit.isPending} disabled={revised === null || flagged > 2000 || same}>
          ارسال برای فرستنده
        </Button>
      </StickyAction>
    </form>
  );
}
