'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AdminEmpty, AdminError, AdminPage } from '@/components/admin/AdminPage';
import { TIER_FA } from '@/lib/admin/labels';

const TIERS = ['four_wheel', 'hand_cart', 'two_wheel', 'on_foot'] as const;

type Rule = {
  id?: string;
  tier: string;
  baseFee: number;
  perKmRate: number;
  minFee?: number | null;
  weightSurchargeThreshold?: number | null;
  weightSurchargePerKg?: number | null;
};

const empty = (tier: string): Rule => ({
  tier,
  baseFee: 0,
  perKmRate: 0,
  minFee: 0,
  weightSurchargeThreshold: 10,
  weightSurchargePerKg: 0,
});

export default function Pricing() {
  const qc = useQueryClient();
  const { data, isLoading, isError } = useQuery<{ items: Rule[] }>({
    queryKey: ['admin-pricing'],
    queryFn: async () => {
      const res = await fetch('/api/admin/pricing');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'خطا');
      return json;
    },
  });
  const [drafts, setDrafts] = useState<Record<string, Rule>>({});
  useEffect(() => {
    const next: Record<string, Rule> = {};
    for (const t of TIERS) {
      next[t] = data?.items.find((r) => r.tier === t) ?? empty(t);
    }
    setDrafts(next);
  }, [data]);

  const save = useMutation({
    mutationFn: async (rule: Rule) => {
      const res = await fetch('/api/admin/pricing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(rule),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'ذخیره نشد');
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-pricing'] }),
  });

  return (
    <AdminPage num="۱۰" title="قیمت‌گذاری" desc="کرایهٔ فعال هر سرویس — ذخیره، قانون جدید می‌سازد">
      {isError ? <AdminError text="دریافت نرخ‌ها ناموفق بود." /> : null}
      {isLoading ? <AdminEmpty text="در حال بارگذاری…" /> : (
        <div className="grid-2" style={{ gridTemplateColumns: '1fr 1fr' }}>
          {TIERS.map((tier) => {
            const r = drafts[tier] ?? empty(tier);
            const set = (patch: Partial<Rule>) => setDrafts((d) => ({ ...d, [tier]: { ...r, ...patch } }));
            return (
              <div key={tier} className="card">
                <div className="card-title">{TIER_FA[tier]}</div>
                <div className="form-grid">
                  <div className="label">کرایه پایه (تومان)</div>
                  <input className="input" type="number" value={r.baseFee} onChange={(e) => set({ baseFee: Number(e.target.value) })} />
                  <div className="label">نرخ هر کیلومتر (تومان)</div>
                  <input className="input" type="number" value={r.perKmRate} onChange={(e) => set({ perKmRate: Number(e.target.value) })} />
                  <div className="label">حداقل کرایه (تومان)</div>
                  <input className="input" type="number" value={r.minFee ?? 0} onChange={(e) => set({ minFee: Number(e.target.value) })} />
                  <div className="label">آستانه وزن (kg)</div>
                  <input className="input" type="number" value={r.weightSurchargeThreshold ?? 0} onChange={(e) => set({ weightSurchargeThreshold: Number(e.target.value) })} />
                  <div className="label">مازاد هر کیلو (تومان)</div>
                  <input className="input" type="number" value={r.weightSurchargePerKg ?? 0} onChange={(e) => set({ weightSurchargePerKg: Number(e.target.value) })} />
                  <div style={{ marginTop: 12 }}>
                    <button type="button" className="btn btn-primary" disabled={save.isPending} onClick={() => save.mutate(r)}>
                      {save.isPending ? 'در حال ذخیره…' : 'ذخیره تغییرات'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {save.isError ? <p style={{ color: 'var(--danger)' }}>{(save.error as Error).message}</p> : null}
      {save.isSuccess ? <p style={{ color: 'var(--success)', fontSize: '.82rem' }}>ذخیره شد.</p> : null}
    </AdminPage>
  );
}
