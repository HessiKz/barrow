'use client';

import { Switch } from '@/components/ui/switch';
import { usePush } from '@/lib/push/use-push';

const NOTE: Record<string, string> = {
  unsupported: 'این مرورگر اعلان ندارد. روی آیفون، اول بارو را به صفحهٔ اصلی اضافه کنید.',
  denied: 'اعلان‌ها در تنظیمات مرورگر مسدود شده است. از آنجا اجازه دهید.',
};

/** The notifications switch for account pages. Hidden when the server has no push. */
export function PushSettingRow() {
  const { state, busy, error, enable, disable } = usePush();
  if (state === 'unavailable') return null;
  return (
    <Switch
      label="اعلان روی این دستگاه"
      description={error ?? NOTE[state] ?? 'خبر تغییر وضعیت سفارش حتی وقتی برنامه بسته است'}
      checked={state === 'on'}
      loading={busy || state === 'loading'}
      disabled={state === 'unsupported' || state === 'denied'}
      onChange={(on) => void (on ? enable() : disable())}
    />
  );
}
