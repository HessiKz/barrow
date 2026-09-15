'use client';

import Map from '@/components/shared/MapView';

/**
 * نقشهٔ واقعی پشت شیت ورود (سبک اسنپ‌باکس).
 * بدون تعامل — فقط پس‌زمینهٔ زندهٔ شهر.
 */
export function AuthMapBackdrop() {
  return (
    <div className="bx-auth-map" aria-hidden>
      <Map
        className="bx-auth-map-canvas"
        center={[35.715, 51.405]}
        zoom={15}
        interactive={false}
      />
      <div className="bx-auth-map-fade" />
    </div>
  );
}

export default AuthMapBackdrop;
