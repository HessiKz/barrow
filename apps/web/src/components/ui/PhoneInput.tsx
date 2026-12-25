'use client';

import { fromPersianDigits, toPersianDigits } from '@barrow/types';
import { forwardRef, type ChangeEvent, type InputHTMLAttributes } from 'react';
import { useFieldProps } from '@/components/ui/field';
import { cn } from '@/lib/utils';

export interface PhoneInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> {
  /** Latin digits, at most 11. */
  value?: string;
  onChange?: (value: string) => void;
  /** Show as «۰۹۱۲ ۰۰۰ ۰۰۰۰». The value stays plain digits. */
  grouped?: boolean;
}

/** Plain digits in groups of 4, 3, 4 for display. */
export function groupPhone(digits: string): string {
  return [digits.slice(0, 4), digits.slice(4, 7), digits.slice(7)].filter(Boolean).join(' ');
}

/** Normalises Persian or Arabic digits and a +98 / 0098 prefix to 09xxxxxxxxx. */
export function normalizePhone(raw: string): string {
  const latin = fromPersianDigits(raw).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  return latin
    .replace(/[^0-9+]/g, '')
    .replace(/^(\+98|0098)/, '0')
    .replace(/\+/g, '')
    .slice(0, 11);
}

export const PhoneInput = forwardRef<HTMLInputElement, PhoneInputProps>(function PhoneInput(
  { onChange, value, className, defaultValue, grouped, ...props },
  ref,
) {
  const show = (digits: string) => toPersianDigits(grouped ? groupPhone(digits) : digits);
  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const cleaned = normalizePhone(e.target.value);
    e.target.value = show(cleaned);
    onChange?.(cleaned);
  };

  return (
    <input
      ref={ref}
      type="tel"
      inputMode="numeric"
      autoComplete="tel-national"
      dir="ltr"
      placeholder="۰۹۱۲۳۴۵۶۷۸۹"
      onChange={handleChange}
      {...props}
      {...useFieldProps(props)}
      value={value === undefined ? undefined : show(value)}
      defaultValue={defaultValue}
      className={cn('ui-input', 'ui-input--phone', className)}
    />
  );
});

export default PhoneInput;
