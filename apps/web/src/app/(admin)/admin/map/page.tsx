'use client';

import { useQuery } from '@tanstack/react-query';
import Map from '@/components/shared/MapView';

type CourierLocation = {
  courierId: string;
  orderNumber: string;
  lat: number;
  lng: number;
  recordedAt: string;
};

export default function LiveMapPage() {
  const { data: locations = [], isLoading, isError } = useQuery<CourierLocation[]>({
    queryKey: ['admin', 'live-locations'],
    queryFn: async () => {
      const response = await fetch('/api/admin/live-locations');
      if (!response.ok) throw new Error('Could not load courier locations');
      return response.json();
    },
    refetchInterval: 15_000,
  });

  const latestUpdate = locations.reduce<string | null>((latest, location) => {
    if (!latest || new Date(location.recordedAt) > new Date(latest)) return location.recordedAt;
    return latest;
  }, null);

  return (
    <section className="live-map-page">
      <div className="live-map-heading">
        <div>
          <span className="live-map-eyebrow">عملیات</span>
          <h1>نقشه زنده</h1>
          <p>موقعیت زنده سفیران — حتی بدون سفارش فعال، اگر موقعیت ارسال شده باشد روی نقشه می‌ماند.</p>
        </div>
        <div className="live-map-status" aria-live="polite">
          <span className="live-map-pulse" />
          {isLoading ? 'در حال اتصال…' : `${locations.length} سفیر آنلاین`}
        </div>
      </div>

      <div className="live-map-canvas">
        <Map
          center={locations[0] ? [locations[0].lat, locations[0].lng] : [35.6892, 51.389]}
          zoom={locations.length ? 13 : 11}
          markers={locations.map((location) => ({
            lat: location.lat,
            lng: location.lng,
            label: location.orderNumber,
            icon: 'courier' as const,
          }))}
        />
        <div className="live-map-legend">
          <span className="live-map-legend-dot" />
          سفیر فعال
        </div>
        {!isLoading && (isError || locations.length === 0) ? (
          <div className="live-map-empty">
            <strong>{isError ? 'دریافت موقعیت‌ها ناموفق بود' : 'سفیر فعالی روی نقشه نیست'}</strong>
            <span>{isError ? 'اتصال را دوباره بررسی کنید.' : 'با ارسال موقعیت توسط سفیر، اینجا نمایش داده می‌شود.'}</span>
          </div>
        ) : null}
      </div>

      <footer className="live-map-footer">
        <span>آخرین به‌روزرسانی: {latestUpdate ? new Intl.DateTimeFormat('fa-IR', { timeStyle: 'short' }).format(new Date(latestUpdate)) : '—'}</span>
        <span>به‌روزرسانی خودکار فعال است</span>
      </footer>

      <style>{`
        .live-map-page{max-width:1280px;margin:0 auto}.live-map-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:24px;margin-bottom:20px}.live-map-eyebrow{display:block;margin-bottom:5px;color:var(--accent-600);font-size:.72rem;font-weight:800}.live-map-heading h1{margin:0;color:var(--ink-900);font-size:1.55rem}.live-map-heading p{margin:7px 0 0;color:var(--ink-500);font-size:.84rem}.live-map-status{display:flex;align-items:center;gap:8px;flex:none;padding:9px 12px;border:1px solid var(--cream-300);border-radius:999px;background:var(--cream-50);color:var(--ink-700);font-size:.76rem;font-weight:700}.live-map-pulse{width:8px;height:8px;border-radius:50%;background:var(--success);box-shadow:0 0 0 4px color-mix(in srgb,var(--success) 15%,transparent);animation:livePulse 1.8s ease-in-out infinite}.live-map-canvas{position:relative;height:min(66vh,650px);min-height:420px;overflow:hidden;border:1px solid var(--cream-300);border-radius:18px;background:var(--cream-100);box-shadow:0 18px 40px color-mix(in srgb,var(--ink-900) 8%,transparent)}.live-map-legend{position:absolute;right:16px;bottom:16px;z-index:10;display:flex;align-items:center;gap:7px;padding:9px 11px;border:1px solid var(--cream-300);border-radius:10px;background:color-mix(in srgb,var(--cream-50) 92%,transparent);color:var(--ink-700);font-size:.74rem;font-weight:700;backdrop-filter:blur(8px)}.live-map-legend-dot{width:10px;height:10px;border:2px solid #fff;border-radius:50%;background:var(--ink-900);box-shadow:0 1px 4px rgba(0,0,0,.3)}.live-map-empty{position:absolute;z-index:10;top:50%;left:50%;width:min(320px,calc(100% - 40px));transform:translate(-50%,-50%);padding:18px;text-align:center;border:1px solid var(--cream-300);border-radius:14px;background:color-mix(in srgb,var(--cream-50) 94%,transparent);box-shadow:0 12px 35px color-mix(in srgb,var(--ink-900) 14%,transparent);backdrop-filter:blur(8px)}.live-map-empty strong{display:block;color:var(--ink-900);font-size:.92rem}.live-map-empty span{display:block;margin-top:6px;color:var(--ink-500);font-size:.76rem;line-height:1.8}.live-map-footer{display:flex;justify-content:space-between;gap:12px;margin-top:12px;color:var(--ink-500);font-size:.73rem}@keyframes livePulse{50%{transform:scale(.8);opacity:.55}}@media(max-width:780px){.live-map-heading{display:block;margin-bottom:14px}.live-map-heading h1{font-size:1.25rem}.live-map-heading p{font-size:.76rem;line-height:1.75}.live-map-status{display:inline-flex;margin-top:12px}.live-map-canvas{height:calc(100svh - 245px);min-height:360px;border-radius:14px}.live-map-footer{font-size:.65rem}.live-map-legend{right:10px;bottom:10px}}
      `}</style>
    </section>
  );
}
