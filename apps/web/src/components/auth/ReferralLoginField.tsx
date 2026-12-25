'use client';

import { useEffect, useId, useState } from 'react';
import { ChevronDownIcon } from '@/components/icons/v2';
import { normalizeReferralCode } from '@/lib/referral/code';
import { Input } from '@/components/ui/field';
import styles from './auth.module.css';

/** Answer of GET /api/referral/check. It ignores the phone number. */
export type RefGate = { locked?: boolean; valid: boolean; canApply: boolean };

/**
 * Optional referral code at sign-in. Collapsed by default. A code that came in
 * through an invite link is filled and read-only.
 */
export function ReferralLoginField({
  value,
  linkLocked,
  onChange,
  onGate,
}: {
  phone?: string;
  value: string;
  linkLocked: boolean;
  onChange: (value: string) => void;
  onGate: (gate: RefGate | null) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [gate, setGate] = useState<RefGate | null>(null);
  const code = normalizeReferralCode(value);
  const expanded = open || linkLocked || Boolean(value.trim());

  useEffect(() => {
    if (!code) {
      setGate(null);
      onGate(null);
      return;
    }
    const ac = new AbortController();
    const timer = window.setTimeout(() => {
      fetch(`/api/referral/check?code=${encodeURIComponent(code)}`, { signal: ac.signal })
        .then((r) => (r.ok ? (r.json() as Promise<RefGate>) : null))
        .then((json) => {
          if (ac.signal.aborted) return;
          setGate(json);
          onGate(json);
        })
        .catch(() => undefined);
    }, 300);
    return () => {
      ac.abort();
      window.clearTimeout(timer);
    };
    // onGate is a state setter from the parent; it does not need to re-run the check.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  if (!expanded) {
    return (
      <button type="button" className={styles.textButton} aria-expanded={false} aria-controls={`${id}-panel`} onClick={() => setOpen(true)}>
        کد معرف دارید؟
        <ChevronDownIcon size={18} />
      </button>
    );
  }

  let note = '';
  let tone: 'ok' | 'bad' | undefined;
  if (linkLocked) {
    note = 'کد معرف از لینک دعوت آمده و قابل تغییر نیست.';
  } else if (code && gate) {
    if (!gate.valid) {
      note = 'این کد معرف پیدا نشد.';
      tone = 'bad';
    } else if (!gate.canApply) {
      note = 'این کد روی حساب شما قابل ثبت نیست و نادیده گرفته می‌شود.';
    } else {
      note = 'کد معتبر است و بعد از ورود ثبت می‌شود.';
      tone = 'ok';
    }
  }

  return (
    <div className={styles.referral} id={`${id}-panel`}>
      <Input
        id={`${id}-input`}
        type="text"
        autoComplete="off"
        readOnly={linkLocked}
        placeholder="کد معرف"
        aria-label="کد معرف"
        value={value}
        className={styles.refInput}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
      />
      {note ? (
        <p className={styles.referralNote} data-tone={tone} aria-live="polite">
          {note}
        </p>
      ) : null}
    </div>
  );
}
