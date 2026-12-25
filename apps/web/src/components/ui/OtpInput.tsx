'use client';

import { fromPersianDigits, toPersianDigits } from '@barrow/types';
import { useState } from 'react';
import { cn } from '@/lib/utils';

function onlyDigits(value: string) {
  return fromPersianDigits(value)
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[^0-9]/g, '');
}

/**
 * One real input under six drawn cells, so paste, SMS autofill and screen
 * readers see a single field.
 */
export function OtpInput({
  value,
  onChange,
  onComplete,
  length = 6,
  disabled,
  invalid,
  autoFocus,
  label = 'کد تأیید',
}: {
  value?: string;
  onChange?: (value: string) => void;
  onComplete?: (value: string) => void;
  length?: number;
  disabled?: boolean;
  invalid?: boolean;
  autoFocus?: boolean;
  label?: string;
}) {
  const [inner, setInner] = useState('');
  const [focused, setFocused] = useState(false);
  const code = value ?? inner;

  const update = (raw: string) => {
    const next = onlyDigits(raw).slice(0, length);
    if (next === code) return;
    setInner(next);
    onChange?.(next);
    if (next.length === length) onComplete?.(next);
  };

  return (
    <div className={cn('ui-otp', invalid && 'is-invalid')} dir="ltr">
      <input
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        aria-label={label}
        aria-invalid={invalid || undefined}
        autoFocus={autoFocus}
        disabled={disabled}
        value={code}
        onChange={(e) => update(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      />
      {Array.from({ length }, (_, i) => (
        <span
          key={i}
          aria-hidden="true"
          className={cn('ui-otp-cell', code[i] && 'is-filled', focused && i === Math.min(code.length, length - 1) && 'is-active')}
        >
          {code[i] ? toPersianDigits(code[i]) : ''}
        </span>
      ))}
    </div>
  );
}

export default OtpInput;
