'use client';

import { useState } from 'react';
import { TierIcon } from '@/components/icons/TierIcon';
import { TIER_OPTIONS, type CourierTier, type Vehicle, type VehicleInput } from '@/lib/courier/vehicles';

export function vehicleToInput(v?: Vehicle | null): VehicleInput {
  return {
    tier: v?.tier ?? 'two_wheel',
    title: v?.title ?? '',
    color: v?.color ?? '',
    capacityKg: v?.capacityKg ?? null,
    notes: v?.notes ?? '',
  };
}

export function VehicleForm({
  initial,
  submitLabel,
  busy,
  error,
  onSubmit,
}: {
  initial: VehicleInput;
  submitLabel: string;
  busy: boolean;
  error?: string;
  onSubmit: (input: VehicleInput) => void;
}) {
  const [form, setForm] = useState<VehicleInput>(initial);
  const [capacity, setCapacity] = useState(initial.capacityKg === null ? '' : String(initial.capacityKg));
  const set = <K extends keyof VehicleInput>(key: K, value: VehicleInput[K]) => setForm((f) => ({ ...f, [key]: value }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = capacity.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).trim();
    const capacityKg = normalized === '' ? null : Number(normalized);
    onSubmit({
      ...form,
      title: form.title.trim(),
      color: form.color.trim(),
      notes: form.notes.trim(),
      capacityKg: capacityKg !== null && Number.isFinite(capacityKg) ? capacityKg : null,
    });
  };

  return (
    <form className="bx-vform" onSubmit={submit}>
      <fieldset className="bx-vform-tiers">
        <legend>نوع وسیله</legend>
        {TIER_OPTIONS.map((t) => (
          <label key={t.key} className={`bx-vform-tier${form.tier === t.key ? ' is-active' : ''}`}>
            <input
              type="radio"
              name="tier"
              value={t.key}
              checked={form.tier === t.key}
              onChange={() => set('tier', t.key as CourierTier)}
            />
            <TierIcon tier={t.key} size={44} />
            <span>{t.label}</span>
          </label>
        ))}
      </fieldset>

      <label className="bx-field">
        <span>نام وسیله</span>
        <input
          value={form.title}
          maxLength={80}
          onChange={(e) => set('title', e.target.value)}
          placeholder="مثلاً دوچرخه کوهستان"
        />
      </label>
      <div className="bx-field-row">
        <label className="bx-field">
          <span>رنگ</span>
          <input value={form.color} maxLength={40} onChange={(e) => set('color', e.target.value)} placeholder="مشکی" />
        </label>
        <label className="bx-field">
          <span>ظرفیت بار (کیلو)</span>
          <input
            value={capacity}
            inputMode="decimal"
            onChange={(e) => setCapacity(e.target.value)}
            placeholder="۲۰"
          />
        </label>
      </div>
      <label className="bx-field">
        <span>توضیحات</span>
        <textarea
          rows={2}
          value={form.notes}
          maxLength={500}
          onChange={(e) => set('notes', e.target.value)}
          placeholder="برند، سبد، قفل یا هر نکته‌ای"
        />
      </label>
      {error ? <div className="bx-inline-error">{error}</div> : null}
      <button type="submit" className="bx-btn" disabled={busy}>
        {busy ? 'در حال ذخیره…' : submitLabel}
      </button>
    </form>
  );
}

export default VehicleForm;
