'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppHeader } from '@/components/snapp/AppHeader';
import { formatToman, fromPersianDigits, toPersianDigits } from '@barrow/types';

type Bank = { cardNumber?: string; sheba?: string; walletBalance?: number; error?: string };

export default function CourierBank() {
  const qc = useQueryClient();
  const { data } = useQuery<Bank>({
    queryKey: ['courier-bank'],
    queryFn: async () => {
      const r = await fetch('/api/courier/bank');
      return r.json();
    },
  });
  const [card, setCard] = useState('');
  const [sheba, setSheba] = useState('');
  useEffect(() => {
    if (data?.cardNumber) setCard(data.cardNumber);
    if (data?.sheba) setSheba(data.sheba);
  }, [data?.cardNumber, data?.sheba]);

  const save = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/courier/bank', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cardNumber: fromPersianDigits(card), sheba: fromPersianDigits(sheba) }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'ذخیره نشد');
      return json;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['courier-bank'] }),
  });
  const payout = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/courier/payout', { method: 'POST', body: '{}' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'ثبت تسویه ناموفق بود');
      return json as { id: string };
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['courier-bank'] }),
  });

  const cardDigits = fromPersianDigits(card).replace(/\D/g, '');
  const shebaNorm = fromPersianDigits(sheba).replace(/\s/g, '').toUpperCase();

  return (
    <>
      <AppHeader title="اطلاعات بانکی" brand={false} backHref="/courier/settings" />
      <div className="bx-page">
        <div className="bx-panel" style={{ marginBottom: 14 }}>
          <div className="bx-row-sub">موجودی قابل تسویه</div>
          <div className="bx-price" style={{ fontSize: '1.2rem', marginTop: 4 }}>{formatToman(data?.walletBalance ?? 0)}</div>
        </div>
        <div className="bx-panel">
          <label className="bx-row-sub" style={{ display: 'block', marginBottom: 8 }}>شماره کارت</label>
          <input
            className="bx-auth-input"
            dir="ltr"
            inputMode="numeric"
            placeholder="۱۶ رقم"
            value={toPersianDigits(card)}
            onChange={(e) => setCard(fromPersianDigits(e.target.value).replace(/\D/g, '').slice(0, 16))}
          />
          <label className="bx-row-sub" style={{ display: 'block', margin: '14px 0 8px' }}>شماره شبا</label>
          <input
            className="bx-auth-input"
            dir="ltr"
            placeholder="IR و ۲۴ رقم"
            value={sheba}
            onChange={(e) => setSheba(e.target.value.replace(/\s/g, '').toUpperCase().slice(0, 26))}
          />
          {save.isError ? <p className="bx-row-sub" style={{ color: 'var(--danger)', marginTop: 10 }}>{(save.error as Error).message}</p> : null}
          {save.isSuccess ? <p className="bx-row-sub" style={{ color: 'var(--success, #4a7c59)', marginTop: 10 }}>ذخیره شد</p> : null}
          <button
            type="button"
            className="bx-btn"
            style={{ width: '100%', marginTop: 16 }}
            disabled={save.isPending || cardDigits.length !== 16 || !(shebaNorm.length === 26 && shebaNorm.startsWith('IR'))}
            onClick={() => save.mutate()}
          >
            {save.isPending ? 'در حال ذخیره…' : 'ذخیره کارت و شبا'}
          </button>
        </div>
        <div className="bx-panel" style={{ marginTop: 14 }}>
          <p className="bx-row-sub" style={{ lineHeight: 1.6, marginBottom: 12 }}>
            درخواست تسویه به‌صورت تیکت برای ادمین ثبت می‌شود. بعد از تأیید، مبلغ کیف پول به همین حساب می‌رود.
          </p>
          {payout.isError ? <p className="bx-row-sub" style={{ color: 'var(--danger)' }}>{(payout.error as Error).message}</p> : null}
          {payout.isSuccess ? <p className="bx-row-sub" style={{ color: 'var(--success, #4a7c59)' }}>تیکت تسویه ثبت شد</p> : null}
          <button
            type="button"
            className="bx-btn bx-btn-ghost"
            style={{ width: '100%' }}
            disabled={payout.isPending || (data?.walletBalance ?? 0) < 1000}
            onClick={() => payout.mutate()}
          >
            {payout.isPending ? 'در حال ثبت…' : 'درخواست تسویه حساب'}
          </button>
        </div>
      </div>
    </>
  );
}
