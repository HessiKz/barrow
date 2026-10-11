'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatToman, toPersianDigits } from '@barrow/types';
import { normalizeReferralCode } from '@/lib/referral/code';

type Referral = {
  code?: string;
  used?: boolean;
  enabled?: boolean;
  referrerBonus?: number;
  inviteeBonus?: number;
  error?: string;
};

export function ReferralCard() {
  const qc = useQueryClient();
  const [input, setInput] = useState('');
  const [copied, setCopied] = useState(false);
  const { data } = useQuery<Referral>({
    queryKey: ['referral'],
    queryFn: async () => {
      const r = await fetch('/api/referral');
      return r.json();
    },
  });
  const apply = useMutation({
    mutationFn: async (code: string) => {
      const r = await fetch('/api/referral', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const json = await r.json();
      if (!r.ok) throw new Error(json.error || 'ثبت کد ناموفق بود');
      return json;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['referral'] });
      void qc.invalidateQueries({ queryKey: ['wallet'] });
      setInput('');
    },
  });

  if (!data?.code) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(data.code || '');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="bx-panel" style={{ marginBottom: 16 }}>
      <div style={{ fontWeight: 800, marginBottom: 6 }}>کد معرف</div>
      <p style={{ fontSize: '.82rem', color: 'var(--ink-500)', lineHeight: 1.6, marginBottom: 12 }}>
        این کد را به دوستانتان بدهید. با ثبت‌نام، هر دو طرف اعتبار کیف پول می‌گیرید
        {data.referrerBonus ? ` (دعوت‌کننده ${formatToman(data.referrerBonus)}` : ''}
        {data.inviteeBonus ? `، دعوت‌شده ${formatToman(data.inviteeBonus)})` : data.referrerBonus ? ')' : '.'}
      </p>
      <button
        type="button"
        className="bx-btn bx-btn-ghost"
        style={{ width: '100%', letterSpacing: '.12em', fontFamily: 'inherit' }}
        onClick={() => void copy()}
      >
        {copied ? 'کپی شد' : toPersianDigits(data.code || '')}
      </button>
      {!data.used && data.enabled !== false ? (
        <form
          style={{ marginTop: 12 }}
          onSubmit={(e) => {
            e.preventDefault();
            const code = normalizeReferralCode(input);
            if (code) apply.mutate(code);
          }}
        >
          <input
            className="bx-auth-input"
            placeholder="کد معرف دارید؟"
            value={input}
            onChange={(e) => setInput(e.target.value.toUpperCase())}
            autoComplete="off"
            style={{ direction: 'ltr', textAlign: 'center', letterSpacing: '.08em' }}
          />
          <button type="submit" className="bx-btn" style={{ width: '100%', marginTop: 8 }} disabled={apply.isPending || !normalizeReferralCode(input)}>
            {apply.isPending ? 'در حال ثبت…' : 'ثبت کد معرف'}
          </button>
          {apply.isError ? (
            <p className="bx-row-sub" style={{ color: 'var(--danger)', marginTop: 8 }}>{(apply.error as Error).message}</p>
          ) : null}
        </form>
      ) : data.used ? (
        <p className="bx-row-sub" style={{ marginTop: 10 }}>کد معرف شما ثبت شده است.</p>
      ) : null}
    </div>
  );
}
