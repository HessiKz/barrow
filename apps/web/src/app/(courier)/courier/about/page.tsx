'use client';

import { AppHeader } from '@/components/snapp/AppHeader';
import { EnamadSeal } from '@/components/brand/EnamadSeal';

export default function CourierAbout() {
  return (
    <>
      <AppHeader title="درباره بارو" brand={false} backHref="/courier/settings" />
      <div className="bx-page">
        <div className="bx-panel" style={{ lineHeight: 1.8 }}>
          <p style={{ fontWeight: 800, marginBottom: 8 }}>بارو</p>
          <p className="bx-row-sub">
            پلتفرم باربری پیاده برای جابه‌جایی بسته‌های سبک در شهر. سفیر بار را پیاده، با چرخ‌دستی یا گاری می‌برد.
          </p>
        </div>
        <div style={{ marginTop: 16 }}>
          <EnamadSeal />
        </div>
      </div>
    </>
  );
}
