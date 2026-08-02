'use client';
import { OtpInput } from '@/components/ui/OtpInput';
import { toPersianDigits } from '@barrow/types';
import { useState } from 'react';

export function OtpStep({ phone, onConfirm }: { phone: string; onConfirm: (code: string) => void }) {
  const [code, setCode] = useState('');

  const handleSubmit = () => {
    if (code.length !== 6) return;
    onConfirm(code);
  };

  return (
    <div className="flex flex-col items-center gap-6">
      <div className="text-center">
        <h1 className="text-xl font-bold text-ink-900">کد تأیید</h1>
        <p className="mt-1 text-sm text-ink-500">
          کد به شماره {toPersianDigits(phone)} ارسال شد
        </p>
      </div>
      <OtpInput onChange={setCode} />
      <button
        onClick={handleSubmit}
        disabled={code.length !== 6}
        className="w-full rounded-lg bg-accent-600 px-4 py-3 text-sm font-bold text-cream-50 hover:bg-accent-500 disabled:opacity-50"
      >
        تأیید
      </button>
      <button
        onClick={() => alert('کد جدید ارسال شد (mock)')}
        className="text-sm text-ink-500 underline"
      >
        ارسال مجدد کد
      </button>
    </div>
  );
}

export default OtpStep;
