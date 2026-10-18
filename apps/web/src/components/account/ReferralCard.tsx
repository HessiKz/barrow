'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { renderSVG } from 'uqr';
import { toPersianDigits } from '@barrow/types';
import { normalizeReferralCode, referralInvitePath } from '@/lib/referral/code';

type Referral = {
  code?: string;
  used?: boolean;
  enabled?: boolean;
  referrerPct?: number;
  error?: string;
};

export function ReferralCard({ audience = 'customer' }: { audience?: 'customer' | 'courier' }) {
  const qc = useQueryClient();
  const [input, setInput] = useState('');
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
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
      setInput('');
    },
  });

  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const path = data?.code ? referralInvitePath(data.code, audience) : '';
  const link = origin && path ? `${origin}${path}` : path;
  const qr = useMemo(
    () => (link ? renderSVG(link, { ecc: 'M', border: 1, blackColor: 'currentColor', whiteColor: 'transparent', pixelSize: 4 }) : ''),
    [link],
  );

  if (!data?.code) return null;

  const copy = async (kind: 'code' | 'link', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 1400);
    } catch {
      setCopied(null);
    }
  };

  return (
    <section className="bx-ref">
      <div className="bx-ref-kicker">دعوت</div>
      <h2 className="bx-ref-title">کد معرف شما</h2>
      <p className="bx-ref-copy">
        این کد، لینک یا QR را بدهید. اگر دعوت‌شده معرف نداشته باشد یا تازه ثبت‌نام کند، همین کد روی حسابش قفل می‌شود و دیگر عوض نمی‌شود.
        {data.referrerPct ? ` سهم شما ${toPersianDigits(data.referrerPct)}٪ از کارمزد سفر اول اوست.` : ''}
      </p>
      <div className="bx-ref-stage">
        <div className="bx-ref-qr" style={{ color: 'var(--ink-900)' }}>
          <span className="bx-ref-ring" aria-hidden="true" />
          <div dangerouslySetInnerHTML={{ __html: qr }} />
        </div>
        <div>
          <button type="button" className="bx-ref-code" onClick={() => void copy('code', data.code || '')}>
            {copied === 'code' ? 'کپی شد' : toPersianDigits(data.code)}
          </button>
          <div className="bx-ref-actions">
            <button type="button" className="bx-btn bx-btn-ghost" onClick={() => void copy('link', link)}>
              {copied === 'link' ? 'لینک کپی شد' : 'کپی لینک'}
            </button>
          </div>
          <div className="bx-ref-link">{link}</div>
        </div>
      </div>
      {data.used ? (
        <div className="bx-ref-lock">معرف شما ثبت شده و قابل تغییر نیست.</div>
      ) : data.enabled !== false ? (
        <form
          className="bx-ref-login"
          onSubmit={(e) => {
            e.preventDefault();
            const code = normalizeReferralCode(input);
            if (code && code !== data.code) apply.mutate(code);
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
          <button type="submit" className="bx-btn" style={{ width: '100%', marginTop: 8 }} disabled={apply.isPending || !normalizeReferralCode(input) || normalizeReferralCode(input) === data.code}>
            {apply.isPending ? 'در حال قفل…' : 'قفل کردن کد معرف'}
          </button>
          {apply.isError ? <p className="bx-ref-note is-bad">{(apply.error as Error).message}</p> : null}
        </form>
      ) : null}
    </section>
  );
}
