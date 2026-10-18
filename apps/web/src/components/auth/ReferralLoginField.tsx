'use client';

import { useEffect, useRef, useState } from 'react';
import { normalizeReferralCode } from '@/lib/referral/code';

export type RefGate = { locked: boolean; canApply: boolean; valid: boolean; newUser: boolean };

export function ReferralLoginField({
  phone,
  value,
  linkLocked,
  onChange,
  onGate,
}: {
  phone: string;
  value: string;
  linkLocked: boolean;
  onChange: (value: string) => void;
  onGate: (gate: RefGate | null) => void;
}) {
  const ready = /^09\d{9}$/.test(phone);
  const [gate, setGate] = useState<RefGate | null>(null);
  const onGateRef = useRef(onGate);
  onGateRef.current = onGate;

  useEffect(() => {
    if (!ready) {
      setGate(null);
      onGateRef.current(null);
      return;
    }
    const ac = new AbortController();
    const q = new URLSearchParams({ phone });
    const code = normalizeReferralCode(value);
    if (value.trim()) q.set('code', code || value.trim());
    const timer = window.setTimeout(() => {
      fetch(`/api/referral/check?${q}`, { signal: ac.signal })
        .then((r) => r.json())
        .then((json: RefGate) => {
          setGate(json);
          onGateRef.current(json);
        })
        .catch(() => undefined);
    }, value.trim() ? 280 : 0);
    return () => {
      ac.abort();
      window.clearTimeout(timer);
    };
  }, [phone, ready, value]);

  if (!ready) return null;

  if (gate?.locked) {
    return (
      <div className="bx-ref-login">
        <div className="bx-ref-lock">این شماره قبلاً معرف دارد. کد معرفش قفل است و عوض نمی‌شود.</div>
      </div>
    );
  }

  const note = !value.trim()
    ? linkLocked
      ? 'کد دعوت روی این ورود قفل شده است.'
      : gate?.newUser
        ? 'شماره تازه است. اگر کسی دعوتتان کرده، کدش را بنویسید.'
        : 'این شماره هنوز معرف ندارد. می‌توانید کد بقیه را وارد کنید.'
    : gate?.valid
      ? 'کد معتبر است و بعد از ورود قفل می‌شود.'
      : gate
        ? 'این کد معرف پیدا نشد.'
        : 'در حال بررسی…';

  return (
    <div className="bx-ref-login">
      <label className="bx-auth-label" htmlFor="bx-ref-login-code">کد معرف</label>
      <input
        id="bx-ref-login-code"
        className="bx-auth-input"
        type="text"
        autoComplete="off"
        readOnly={linkLocked}
        placeholder="کد دعوت"
        value={value}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        style={{ direction: 'ltr', textAlign: 'center', letterSpacing: '.08em' }}
      />
      <p className={`bx-ref-note${gate?.valid && value.trim() ? ' is-ok' : gate && value.trim() && !gate.valid ? ' is-bad' : ''}`}>{note}</p>
    </div>
  );
}
