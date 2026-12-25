'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fromPersianDigits, toPersianDigits } from '@barrow/types';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLoginModal } from '@/components/auth/LoginModal';
import { tierInfo } from '@/components/order/ServicePicker';
import { MinusIcon, PencilIcon, PlusIcon } from '@/components/icons/v2';
import {
  Button,
  Field,
  Input,
  ListRow,
  Money,
  PhoneInput,
  Road,
  RouteLine,
  Segmented,
  SectionHeading,
  SkeletonPage,
  SkyField,
  StickyAction,
  Surface,
  Textarea,
  VehicleIcon,
} from '@/components/ui';
import { useMe, type Me } from '@/lib/auth/me';
import { apiFetch, errorMessage, isApiError } from '@/lib/http/api';
import { useRouter } from '@/lib/motion/navigation';
import { missingStepHref, useDraftOwner, useDraftReady, useOrderDraft } from '@/lib/store/order-draft';
import { faAddress, fullAddress } from '@/lib/format/address';
import { formatKm, overLimitKm, priceFor, pricingQuery, routeErrorText, routeQuery } from '../_lib/quote';
import type { OrderRecord } from '../_lib/order';
import styles from './details.module.css';

/** What a submit ended as, when it did not fail. */
type Result =
  | { kind: 'placed'; order: OrderRecord }
  | { kind: 'changed'; from: number; to: number }
  | { kind: 'stopped'; message?: string };

const latinWeight = (v: string) =>
  fromPersianDigits(v)
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[٫,/]/g, '.')
    .replace(/[^\d.]/g, '')
    .slice(0, 6);

export default function PackageDetailsPage() {
  const ready = useDraftReady();
  return ready ? <DetailsForm /> : <SkeletonPage />;
}

function DetailsForm() {
  const router = useRouter();
  const qc = useQueryClient();
  const { requireLogin } = useLoginModal();
  const { data: me } = useMe();
  useDraftOwner(me?.id);
  const draft = useOrderDraft();
  const { origin, destination, tier, recipientName, recipientPhone, parcelDescription, paidBy } = draft;

  const [weight, setWeight] = useState(() => String(draft.declaredWeightKg || 1));
  const [tried, setTried] = useState(false);
  const [changed, setChanged] = useState<{ from: number; to: number } | null>(null);
  const [note, setNote] = useState('');
  const done = useRef(false);
  const busy = useRef(false);
  const form = useRef<HTMLFormElement>(null);

  const missing = missingStepHref({ origin, destination, tier });
  useEffect(() => {
    if (missing && !done.current) router.replace(missing);
  }, [missing, router]);

  const pricing = useQuery(pricingQuery(tier));
  const route = useQuery(routeQuery(origin, destination));
  const kg = Number(weight);
  const weightOk = kg > 0 && kg <= 2000;
  // The server judges the price. After it refuses one, its own price is shown for the same input.
  const input = JSON.stringify([tier, origin?.lat, origin?.lng, destination?.lat, destination?.lng, kg]);
  const [serverPrice, setServerPrice] = useState<{ input: string; price: number } | null>(null);
  const price =
    serverPrice?.input === input ? serverPrice.price : priceFor(pricing.data, route.data, weightOk ? kg : 1);
  const tooFar = overLimitKm(pricing.data, route.data);
  // «خودم هستم» fills the recipient from the signed-in profile; a second tap clears it.
  const mine = Boolean(me?.id) && recipientName === (me?.fullName ?? '') && recipientPhone === (me?.phone ?? '');
  const setWeightTo = (next: number) => {
    setWeight(String(next));
    setChanged(null);
    draft.setParcel(parcelDescription, next);
  };

  const errors = {
    name: recipientName.trim().length < 2 ? 'نام گیرنده را بنویسید' : undefined,
    phone: !/^09\d{9}$/.test(recipientPhone) ? 'شمارهٔ موبایل ۱۱ رقمی که با ۰۹ شروع می‌شود' : undefined,
    weight: !weightOk ? 'وزن باید بیشتر از صفر و حداکثر ۲۰۰۰ کیلو باشد' : undefined,
  };

  const create = useMutation({
    mutationFn: async (shown: number): Promise<Result> => {
      const order = {
        expectedPrice: shown,
        tier,
        originAddress: fullAddress(origin!.label, origin!.address).slice(0, 500),
        originLat: origin!.lat,
        originLng: origin!.lng,
        destAddress: fullAddress(destination!.label, destination!.address).slice(0, 500),
        destLat: destination!.lat,
        destLng: destination!.lng,
        parcelDescription: parcelDescription.trim(),
        declaredWeightKg: kg,
        recipientName: recipientName.trim(),
        recipientPhone,
        paidBy,
        ...(paidBy === 'recipient' ? { paymentMethod: 'cash' } : {}),
      };
      // The same form keeps its id, so sending it again after a lost reply returns the first order.
      const requestId = useOrderDraft.getState().requestIdFor(JSON.stringify(order));
      /** 409 `price_changed`: nothing was created, and the answer carries the price to agree to. */
      const attempt = async (): Promise<Result> => {
        try {
          return { kind: 'placed', order: await apiFetch<OrderRecord>('/api/orders', { json: { ...order, requestId } }) };
        } catch (e) {
          if (!isApiError(e) || e.code !== 'price_changed' || typeof e.data.price !== 'number') throw e;
          setServerPrice({ input, price: e.data.price });
          void qc.invalidateQueries({ queryKey: pricingQuery(tier).queryKey });
          return { kind: 'changed', from: shown, to: e.data.price };
        }
      };
      try {
        return await attempt();
      } catch (e) {
        if (!isApiError(e) || e.status !== 401) throw e;
        if (!(await requireLogin())) return { kind: 'stopped', message: 'برای ثبت سفارش وارد شوید. اطلاعات شما حفظ شده است.' };
        // A new account is taken to registration first; the draft waits there.
        const viewer = await apiFetch<Me>('/api/auth/me');
        if (!viewer.fullName) return { kind: 'stopped' };
        return await attempt();
      }
    },
    onSuccess: (result) => {
      if (result.kind === 'changed') setChanged(result);
      else if (result.kind === 'stopped') setNote(result.message ?? '');
      else {
        done.current = true;
        useOrderDraft.getState().placed(result.order.id);
        qc.setQueryData(['order', result.order.id], result.order);
        void qc.invalidateQueries({ queryKey: ['orders'] });
        router.replace(`/order/placed?id=${result.order.id}`);
      }
    },
    onSettled: () => {
      busy.current = false;
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    setNote('');
    if (errors.name || errors.phone || errors.weight) {
      // Bring the first wrong field into view.
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    if (price == null || tooFar != null || busy.current) return;
    busy.current = true;
    // Pressing again after a price change accepts the new price, now the shown one.
    setChanged(null);
    create.mutate(price);
  };

  if (done.current || missing) return <SkeletonPage />;

  const vehicle = tierInfo(tier);
  const failure = create.error;
  const unsure = isApiError(failure) && failure.status === 0;
  const loadError = route.error ?? pricing.error;

  return (
    <div className={styles.page}>
      <SkyField
        barTitle="جزئیات بار"
        onBack={() => router.push('/order?step=service')}
        height={125}
      >
        <div className={styles.road}>
          <Road progress={0.8} tier={tier} size={46} />
        </div>
      </SkyField>

      <form ref={form} className={`${styles.body} ui-stagger`} onSubmit={submit} noValidate>
        <Surface>
          <div className={styles.inset}>
            <RouteLine
              origin={{
                label: faAddress(origin?.label),
                detail: faAddress(origin?.address),
                trailing: <PencilIcon size={19} />,
                onClick: () => router.push('/order?step=origin&next=details'),
              }}
              destination={{
                label: faAddress(destination?.label),
                detail: faAddress(destination?.address),
                trailing: <PencilIcon size={19} />,
                onClick: () => router.push('/order?step=dest&next=details'),
              }}
            />
          </div>
          <ListRow
            leading={<VehicleIcon tier={tier!} size={44} state="selected" transitionName="vehicle" />}
            title={vehicle?.label}
            subtitle={route.data ? formatKm(route.data.distanceMeters) : vehicle?.hint}
            trailing={<span className={styles.edit}>تغییر</span>}
            onClick={() => router.push('/order?step=service&next=details')}
          />
        </Surface>

        <section className={styles.group} aria-labelledby="details-recipient">
          <SectionHeading
            title={<span id="details-recipient">گیرنده</span>}
            action={
              me?.id ? (
                <button
                  type="button"
                  className={styles.mine}
                  aria-pressed={mine}
                  onClick={() => (mine ? draft.setRecipient('', '') : draft.setRecipient(me.fullName ?? '', me.phone))}
                >
                  خودم هستم
                </button>
              ) : undefined
            }
          />
          <div className={styles.fields}>
            <Field label="نام گیرنده" error={tried ? errors.name : undefined}>
              <Input
                value={recipientName}
                maxLength={100}
                autoComplete="off"
                onChange={(e) => draft.setRecipient(e.target.value, recipientPhone)}
              />
            </Field>
            <Field label="موبایل گیرنده" error={tried ? errors.phone : undefined}>
              <PhoneInput
                grouped
                autoComplete="off"
                value={recipientPhone}
                onChange={(v) => draft.setRecipient(recipientName, v)}
              />
            </Field>
          </div>
        </section>

        <section className={styles.group} aria-labelledby="details-parcel">
          <SectionHeading title={<span id="details-parcel">بار</span>} />
          <div className={styles.fields}>
            <Field
              label="وزن تقریبی (کیلوگرم)"
              error={weight !== '' || tried ? errors.weight : undefined}
              hint="سفیر هنگام تحویل گرفتن وزن را بررسی می‌کند."
            >
              <div className={styles.stepper}>
                <button
                  type="button"
                  className={styles.step}
                  aria-label="کم کردن وزن"
                  disabled={kg <= 1}
                  onClick={() => setWeightTo(Math.max(1, Math.floor(kg || 1) - 1))}
                >
                  <MinusIcon size={24} />
                </button>
                <Input
                  inputMode="decimal"
                  className={styles.stepInput}
                  value={toPersianDigits(weight)}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => {
                    const next = latinWeight(e.target.value);
                    setWeight(next);
                    setChanged(null);
                    if (Number(next) > 0) draft.setParcel(parcelDescription, Number(next));
                  }}
                />
                <button
                  type="button"
                  className={styles.step}
                  aria-label="زیاد کردن وزن"
                  disabled={kg >= 2000}
                  onClick={() => setWeightTo(Math.min(2000, Math.floor(kg || 0) + 1))}
                >
                  <PlusIcon size={24} />
                </button>
              </div>
            </Field>
            <Field label="توضیح بسته" optional>
              <Textarea
                rows={2}
                maxLength={500}
                placeholder="مثلاً یک جعبه کتاب"
                value={parcelDescription}
                onChange={(e) => draft.setParcel(e.target.value, draft.declaredWeightKg)}
              />
            </Field>
          </div>
        </section>

        <section className={styles.group} aria-labelledby="details-payer">
          <SectionHeading title={<span id="details-payer">چه کسی هزینه را می‌دهد؟</span>} />
          <Segmented
            label="پرداخت‌کننده"
            value={paidBy}
            onChange={draft.setPaidBy}
            options={[
              { value: 'sender', label: 'من (فرستنده)' },
              { value: 'recipient', label: 'گیرنده' },
            ]}
          />
          <p className={styles.hint}>
            {paidBy === 'sender'
              ? 'بعد از اینکه سفیر سفارش را پذیرفت، آنلاین یا نقدی پرداخت می‌کنید.'
              : 'گیرنده هنگام تحویل، مبلغ را نقدی به سفیر می‌دهد.'}
          </p>
        </section>

        <StickyAction className={styles.action}>
          {tooFar != null && route.data ? (
            <div className={styles.error} role="alert">
              <span>
                مسیر {formatKm(route.data.distanceMeters)} است و حداکثر مجاز {tooFar.toLocaleString('fa-IR')} کیلومتر.
              </span>
              <Button size="sm" variant="outline" onClick={() => router.push('/order?step=dest&next=details')}>
                تغییر مقصد
              </Button>
            </div>
          ) : loadError ? (
            <div className={styles.error} role="alert">
              <span>{route.error ? routeErrorText(route.error) : errorMessage(loadError)}</span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void Promise.all([route.refetch(), pricing.refetch()])}
              >
                تلاش دوباره
              </Button>
            </div>
          ) : null}
          {changed ? (
            <div className={styles.warn} role="alert">
              <span>
                قیمت تغییر کرد: از <Money amount={changed.from} /> به <Money amount={changed.to} />. اگر قبول دارید دوباره
                ثبت کنید.
              </span>
            </div>
          ) : null}
          {failure ? (
            <div className={styles.error} role="alert">
              <span>
                {errorMessage(failure)}
                {unsure ? ' دوباره بزنید؛ سفارش تکراری ثبت نمی‌شود.' : ''}
              </span>
              {isApiError(failure) && failure.code === 'distance_too_far' ? (
                <Button size="sm" variant="outline" onClick={() => router.push('/order?step=dest&next=details')}>
                  تغییر مقصد
                </Button>
              ) : unsure ? (
                <Button size="sm" variant="outline" onClick={() => router.push('/customer/orders')}>
                  سفارش‌ها
                </Button>
              ) : null}
            </div>
          ) : null}
          {note ? (
            <p className={styles.warn} role="alert">
              {note}
            </p>
          ) : null}
          <div className={styles.total}>
            <span className={styles.fare}>کرایه</span>
            <Money amount={price} size="lg" animate />
          </div>
          <Button type="submit" size="lg" block loading={create.isPending} disabled={price == null || tooFar != null}>
            {changed ? 'ثبت سفارش با قیمت جدید' : 'ثبت سفارش'}
          </Button>
        </StickyAction>
      </form>
    </div>
  );
}
