'use client';

import { useId, useState, type FormEvent } from 'react';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Button } from '@/components/ui/button';
import { VehicleIcon } from '@/components/ui/vehicle-icon';
import { latinDigits, persianDigits } from '@/lib/courier/jalali';
import { TIER_OPTIONS, type CourierTier, type Vehicle, type VehicleInput } from '@/lib/courier/vehicles';
import { cn } from '@/lib/utils';
import styles from './VehicleForm.module.css';

export function vehicleToInput(v?: Vehicle | null): VehicleInput {
  return {
    tier: v?.tier ?? 'two_wheel',
    title: v?.title ?? '',
    color: v?.color ?? '',
    capacityKg: v?.capacityKg ?? null,
    notes: v?.notes ?? '',
  };
}

/** Parses the capacity field: Persian or Latin digits, empty means not stated. */
export function parseCapacity(raw: string): { value: number | null; error?: string } {
  const text = latinDigits(raw.trim()).replace(/,/g, '.');
  if (!text) return { value: null };
  const n = Number(text);
  if (!Number.isFinite(n) || n <= 0) return { value: null, error: 'ظرفیت را به عدد مثبت وارد کنید' };
  if (n > 2000) return { value: null, error: 'ظرفیت بیشتر از ۲۰۰۰ کیلو قابل ثبت نیست' };
  return { value: n };
}

export function VehicleForm({
  initial,
  submitLabel,
  busy,
  error,
  onSubmit,
  onDirtyChange,
}: {
  initial: VehicleInput;
  submitLabel: string;
  busy: boolean;
  error?: string;
  onSubmit: (input: VehicleInput) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const uid = useId();
  const [form, setForm] = useState<VehicleInput>(initial);
  const [capacity, setCapacity] = useState(initial.capacityKg === null ? '' : persianDigits(String(initial.capacityKg)));
  const [titleErr, setTitleErr] = useState('');
  const [capErr, setCapErr] = useState('');

  const set = <K extends keyof VehicleInput>(key: K, value: VehicleInput[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    onDirtyChange?.(true);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const title = form.title.trim();
    const cap = parseCapacity(capacity);
    setTitleErr(title.length < 2 ? 'نام وسیله را وارد کنید تا در فهرست پیدا شود' : '');
    setCapErr(cap.error ?? '');
    if (title.length < 2 || cap.error) return;
    onSubmit({ ...form, title, color: form.color.trim(), notes: form.notes.trim(), capacityKg: cap.value });
  };

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <fieldset className={styles.tiers}>
        <legend className={styles.legend}>نوع وسیله</legend>
        <p className={styles.tierHint}>سفارش‌هایی به شما پیشنهاد می‌شود که با وسیلهٔ <strong>فعال</strong> هم‌خوان باشد.</p>
        <div className={styles.tierGrid}>
          {TIER_OPTIONS.map((t) => {
            const on = form.tier === t.key;
            return (
              <label key={t.key} className={cn(styles.tier, on && styles.tierOn)}>
                <input
                  type="radio"
                  name={`${uid}-tier`}
                  value={t.key}
                  checked={on}
                  onChange={() => set('tier', t.key as CourierTier)}
                  className="sr-only"
                />
                <VehicleIcon tier={t.key} size={56} state={on ? 'selected' : 'idle'} />
                <span className={styles.tierName}>{t.label}</span>
                <small className={styles.tierDesc}>{t.hint}</small>
              </label>
            );
          })}
        </div>
      </fieldset>

      <Field label="نام وسیله" error={titleErr || undefined} hint="مثلاً «دوچرخه کوهستان» یا «گاری آبی»">
        <Input value={form.title} maxLength={80} onChange={(e) => set('title', e.target.value)} />
      </Field>

      <div className={styles.row}>
        <Field label="رنگ" optional>
          <Input value={form.color} maxLength={40} onChange={(e) => set('color', e.target.value)} />
        </Field>
        <Field label="ظرفیت بار (کیلوگرم)" optional error={capErr || undefined}>
          <Input
            value={capacity}
            inputMode="decimal"
            dir="ltr"
            onChange={(e) => {
              setCapacity(e.target.value);
              setCapErr('');
              onDirtyChange?.(true);
            }}
          />
        </Field>
      </div>

      <Field label="توضیحات" optional hint="برند، سبد، قفل یا هر نکته‌ای که برای سفارش‌دهنده مفید است">
        <Textarea rows={3} value={form.notes} maxLength={500} onChange={(e) => set('notes', e.target.value)} />
      </Field>

      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}

      <Button type="submit" size="lg" block loading={busy}>
        {submitLabel}
      </Button>
    </form>
  );
}

export default VehicleForm;
