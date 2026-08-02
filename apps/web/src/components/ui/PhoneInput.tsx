'use client';

import { fromPersianDigits, toPersianDigits } from '@barrow/types';
import { type InputHTMLAttributes, forwardRef } from 'react';

interface PhoneInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  onChange?: (value: string) => void;
}

export const PhoneInput = forwardRef<HTMLInputElement, PhoneInputProps>(
  ({ onChange, className, ...props }, ref) => {
    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const raw = fromPersianDigits(e.target.value);
      const cleaned = raw.replace(/[^0-9]/g, '').slice(0, 11);
      onChange?.(cleaned);
      e.target.value = toPersianDigits(cleaned);
    };

    return (
      <input
        ref={ref}
        type="tel"
        inputMode="numeric"
        dir="ltr"
        placeholder="۰۹xxxxxxxxx"
        onChange={handleChange}
        className={`w-full rounded-lg border border-cream-300 bg-cream-50 px-4 py-3 text-center text-lg text-ink-900 placeholder:text-ink-300 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/30 ${className ?? ''}`}
        {...props}
      />
    );
  }
);

PhoneInput.displayName = 'PhoneInput';
export default PhoneInput;
