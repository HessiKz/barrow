'use client';

import { AppHeader } from '@/components/snapp/AppHeader';

export default function WalletPage() {
  return (
    <>
      <AppHeader title="کیف پول" backHref="/dashboard" brand={false} />
      <div className="bx-page">
        <div className="bx-empty">کیف پول فرستنده فعلاً غیرفعال است. پرداخت سفارش آنلاین یا نقدی است.</div>
      </div>
    </>
  );
}
