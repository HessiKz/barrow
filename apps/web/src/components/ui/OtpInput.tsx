'use client';

import { useRef, type ClipboardEvent, type KeyboardEvent } from 'react';

const DIGITS = 6;

export function OtpInput({ onChange }: { onChange?: (value: string) => void }) {
  const inputs = useRef<(HTMLInputElement | null)[]>([]);

  const getVal = () => inputs.current.map((el) => el?.value ?? '').join('');

  const setVal = (vals: string[]) => {
    vals.forEach((v, i) => {
      if (inputs.current[i]) inputs.current[i]!.value = v;
    });
    inputs.current[vals.length]?.focus();
    onChange?.(getVal());
  };

  const handleInput = (i: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const digits = e.target.value.replace(/[^0-9]/g, '').replace(/[۰-۹]/g, '');
    if (!digits) return;
    const vals = digits.split('').slice(0, DIGITS - i);
    setVal(vals);
  };

  const handleKeyDown = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !inputs.current[i]?.value && i > 0) {
      inputs.current[i - 1]?.focus();
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const data = e.clipboardData.getData('text').replace(/[^0-9]/g, '');
    setVal(data.split('').slice(0, DIGITS));
  };

  return (
    <div className="flex justify-center gap-3" dir="ltr" onPaste={handlePaste}>
      {Array.from({ length: DIGITS }).map((_, i) => (
        <input
          key={i}
          ref={(el) => { inputs.current[i] = el; }}
          type="tel"
          inputMode="numeric"
          maxLength={1}
          className="h-14 w-12 rounded-lg border border-cream-300 bg-cream-50 text-center text-xl font-bold text-ink-900 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/30"
          onChange={(e) => handleInput(i, e)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          onFocus={(e) => e.target.select()}
        />
      ))}
    </div>
  );
}

export default OtpInput;
