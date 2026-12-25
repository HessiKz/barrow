'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { renderSVG } from 'uqr';
import { toPersianDigits } from '@barrow/types';
import { normalizeReferralCode, referralInvitePath } from '@/lib/referral/code';
import { apiFetch, errorMessage } from '@/lib/http/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { toast } from '@/components/ui/toast';
import { ChevronDownIcon, CopyIcon } from '@/components/icons/v2';
import styles from './account.module.css';

type Referral = {
  code?: string;
  used?: boolean;
  enabled?: boolean;
  referrerPct?: number;
};

/**
 * Your own invite code, link and QR. Entering someone else's code is optional and folded away.
 * `entryOnly` shows just the "کد معرف دارید؟" entry (sign-up: the person has no code yet).
 */
export function ReferralCard({ audience = 'customer', entryOnly = false }: { audience?: 'customer' | 'courier'; entryOnly?: boolean }) {
  const qc = useQueryClient();
  const [input, setInput] = useState('');
  const [entryOpen, setEntryOpen] = useState(false);
  const { data } = useQuery<Referral>({
    queryKey: ['referral'],
    queryFn: () => apiFetch<Referral>('/api/referral'),
    staleTime: 60_000,
  });
  const apply = useMutation({
    mutationFn: (code: string) => apiFetch('/api/referral', { json: { code } }),
    onSuccess: () => {
      toast.success('کد معرف ثبت و قفل شد');
      setInput('');
      setEntryOpen(false);
      void qc.invalidateQueries({ queryKey: ['referral'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const path = data?.code ? referralInvitePath(data?.code, audience) : '';
  const link = origin && path ? `${origin}${path}` : path;
  const qr = useMemo(
    () => (link ? renderSVG(link, { ecc: 'M', border: 1, blackColor: 'currentColor', whiteColor: 'transparent', pixelSize: 4 }) : ''),
    [link],
  );

  if (!entryOnly && !data?.code) return null;

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${what} کپی شد`);
    } catch {
      toast.error('کپی نشد. متن را دستی انتخاب کنید.');
    }
  };

  const normalized = normalizeReferralCode(input);
  const canApply = Boolean(normalized) && normalized !== data?.code && !apply.isPending;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (canApply) apply.mutate(normalized);
  };

  const entry =
    data?.used ? (
      <p className={styles.note}>معرف شما ثبت شده و قابل تغییر نیست.</p>
    ) : data?.enabled !== false ? (
      entryOpen ? (
        <form className={styles.stack} onSubmit={submit} noValidate>
          <Input
            autoComplete="off"
            placeholder="کد معرف"
            aria-label="کد معرف"
            value={input}
            onChange={(e) => setInput(e.target.value.toUpperCase())}
            className={styles.ltrInput}
            autoFocus
          />
          <p className={styles.help}>بعد از ثبت، کد معرف قفل می‌شود و دیگر عوض نمی‌شود.</p>
          <Button type="submit" variant="secondary" block loading={apply.isPending} disabled={!canApply}>
            ثبت کد معرف
          </Button>
        </form>
      ) : (
        <button type="button" className={styles.disclosure} aria-expanded={false} onClick={() => setEntryOpen(true)}>
          کد معرف دارید؟
          <ChevronDownIcon size={18} />
        </button>
      )
    ) : null;

  if (entryOnly) {
    return <section className={styles.referralEntry} aria-label="کد معرف">{entry}</section>;
  }

  return (
    <section className={styles.referral} aria-labelledby="referral-title">
      <div className={styles.referralTop}>
        <div>
          <h3 id="referral-title" className={styles.cardTitle}>کد دعوت شما</h3>
          <p className={styles.help}>
            این کد را بدهید. اگر دعوت‌شده معرف نداشته باشد، کد شما روی حسابش قفل می‌شود.
            {data?.referrerPct ? ` سهم شما ${toPersianDigits(data?.referrerPct ?? 0)}٪ از کارمزد سفر اول اوست.` : ''}
          </p>
        </div>
        <div className={styles.qr} dangerouslySetInnerHTML={{ __html: qr }} />
      </div>

      <div className={styles.codeRow}>
        <span className={styles.code} dir="ltr">{toPersianDigits(data?.code ?? '')}</span>
        <Button variant="secondary" size="sm" icon={<CopyIcon size={16} />} onClick={() => void copy(data?.code ?? '', 'کد')}>
          کپی کد
        </Button>
      </div>
      <div className={styles.linkRow}>
        <button type="button" className={styles.linkText} onClick={() => void copy(link, 'لینک')} disabled={!link}>
          کپی لینک دعوت
        </button>
      </div>

      {entry}
    </section>
  );
}
