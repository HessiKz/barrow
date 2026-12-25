'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@/lib/motion/navigation';
import { apiFetch, errorMessage } from '@/lib/http/api';
import { PageHeader } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { ErrorState } from '@/components/ui/states';
import { SkeletonPage } from '@/components/ui/skeleton';
import { Surface } from '@/components/ui/surface';
import { toast } from '@/components/ui/toast';
import { SuccessCheck } from '@/components/ui/success-check';
import { cardDigits, cardError, formatCard, formatSheba, shebaDigits, shebaError, shebaForApi } from '@/lib/courier/bank';
import styles from './bank.module.css';

type BankInfo = { cardNumber?: string; sheba?: string };

export default function CourierBank() {
  const router = useRouter();
  const qc = useQueryClient();
  const bankQ = useQuery({
    queryKey: ['courier-bank'],
    queryFn: () => apiFetch<BankInfo>('/api/courier/bank'),
  });

  const [card, setCard] = useState('');
  const [sheba, setSheba] = useState('');
  const [touched, setTouched] = useState({ card: false, sheba: false });
  const [saved, setSaved] = useState(false);
  const [serverError, setServerError] = useState('');

  useEffect(() => {
    if (!bankQ.data) return;
    setCard(formatCard(bankQ.data.cardNumber ?? ''));
    setSheba(formatSheba(bankQ.data.sheba ?? ''));
  }, [bankQ.data]);

  const cardMsg = cardError(card);
  const shebaMsg = shebaError(sheba);
  const cardShown = touched.card || cardDigits(card).length === 16 ? cardMsg : null;
  const shebaShown = touched.sheba || shebaDigits(sheba).length === 24 ? shebaMsg : null;
  const dirty =
    bankQ.data !== undefined &&
    (cardDigits(card) !== (bankQ.data.cardNumber ?? '') || shebaDigits(sheba) !== (bankQ.data.sheba ?? '').replace(/^IR/i, ''));

  const save = useMutation({
    mutationFn: () =>
      apiFetch('/api/courier/bank', {
        method: 'PUT',
        json: { cardNumber: cardDigits(card), sheba: shebaForApi(sheba) },
      }),
    onSuccess: async () => {
      setServerError('');
      setSaved(true);
      toast.success('اطلاعات بانکی ذخیره شد');
      await qc.invalidateQueries({ queryKey: ['courier-bank'] });
    },
    onError: (e) => {
      setSaved(false);
      setServerError(errorMessage(e));
    },
  });

  const submit = () => {
    setTouched({ card: true, sheba: true });
    setServerError('');
    if (cardMsg || shebaMsg || save.isPending) return;
    save.mutate();
  };

  return (
    <>
      <PageHeader title="اطلاعات بانکی" backHref="/courier/settings" />
      <div className={styles.body}>
        {bankQ.isPending ? (
          <SkeletonPage />
        ) : bankQ.error ? (
          <ErrorState error={bankQ.error} onRetry={() => void bankQ.refetch()} />
        ) : (
          <>
            <Surface padded className={styles.why}>
              <p>
                درآمد شما به این کارت و شبا واریز می‌شود. اگر کارت یا شبا اشتباه باشد، واریز انجام نمی‌شود و باید دوباره ثبت کنید.
              </p>
              <p className={styles.small}>شماره کارت و شبا باید به نام خودتان باشد.</p>
            </Surface>

            <form
              className={styles.form}
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
              noValidate
            >
              <Field
                label="شماره کارت"
                hint="۱۶ رقم روی کارت. هنگام تایپ خودکار فاصله می‌گذارد."
                error={cardShown || undefined}
              >
                <Input
                  value={formatCard(card)}
                  inputMode="numeric"
                  dir="ltr"
                  autoComplete="cc-number"
                  placeholder="۶۰۳۷ ···· ···· ····"
                  onChange={(e) => {
                    setCard(cardDigits(e.target.value));
                    setSaved(false);
                  }}
                  onBlur={() => setTouched((t) => ({ ...t, card: true }))}
                  aria-invalid={Boolean(cardShown) || undefined}
                />
              </Field>

              <Field
                label="شماره شبا"
                hint="۲۴ رقم بعد از IR. از اپ بانک کپی کنید."
                error={shebaShown || undefined}
              >
                <Input
                  value={formatSheba(sheba)}
                  inputMode="text"
                  dir="ltr"
                  autoComplete="off"
                  placeholder="IR"
                  onChange={(e) => {
                    setSheba(e.target.value);
                    setSaved(false);
                  }}
                  onBlur={() => setTouched((t) => ({ ...t, sheba: true }))}
                  aria-invalid={Boolean(shebaShown) || undefined}
                />
              </Field>

              {serverError ? (
                <p className={styles.error} role="alert">
                  {serverError}
                </p>
              ) : null}

              {saved && !dirty ? (
                <div className={styles.saved} role="status">
                  <SuccessCheck size={32} label="" />
                  <span>ذخیره شد</span>
                </div>
              ) : null}

              <Button type="submit" size="lg" block loading={save.isPending} disabled={!dirty || save.isPending}>
                ذخیره اطلاعات بانکی
              </Button>
            </form>

            <button type="button" className={styles.back} onClick={() => router.push('/courier/settings')}>
              بازگشت به تنظیمات
            </button>
          </>
        )}
      </div>
    </>
  );
}
