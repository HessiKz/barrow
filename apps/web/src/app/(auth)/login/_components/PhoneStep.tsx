'use client';

import { PhoneInput } from '@/components/ui/PhoneInput';
import { useState } from 'react';

export function PhoneStep({ onVerified }: { onVerified: (phone: string) => void }) {
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = () => {
    if (!/^09\d{9}$/.test(phone)) {
      setError('شماره موبایل معتبر نیست');
      return;
    }
    setError('');
    onVerified(phone);
  };

  return (
    <div className="flex flex-col items-center gap-6">
      <div className="text-center">
        <h1 className="text-xl font-bold text-ink-900">ورود</h1>
        <p className="mt-1 text-sm text-ink-500">شماره موبایل خود را وارد کنید</p>
      </div>
      <PhoneInput value={phone} onChange={setPhone} />
      {error && <p className="text-sm text-danger">{error}</p>}
      <button
        onClick={handleSubmit}
        className="w-full rounded-lg bg-accent-600 px-4 py-3 text-sm font-bold text-cream-50 hover:bg-accent-500"
      >
        ارسال کد
      </button>
      <p className="text-xs text-ink-500">
        با ادامه دادن، <span className="text-accent-600 underline">قوانین</span> را می‌پذیرید
      </p>
    </div>
  );
}

export default PhoneStep;
