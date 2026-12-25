'use client';

import Link from 'next/link';
import { use } from 'react';
import { useQuery } from '@tanstack/react-query';
import Map from '@/components/shared/MapView';
import { AdminEmpty, AdminError, AdminPage } from '@/components/admin/AdminPage';

type Loc = { courierId: string; orderNumber: string; lat: number; lng: number };
type Courier = { userId: string; fullName: string; phone: string };

export default function CourierOnMap({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const loc = useQuery<Loc[]>({
    queryKey: ['admin', 'live-locations'],
    queryFn: async () => {
      const res = await fetch('/api/admin/live-locations');
      if (!res.ok) throw new Error('map');
      return res.json();
    },
    refetchInterval: 15_000,
  });
  const courier = useQuery<Courier>({
    queryKey: ['admin-courier', id],
    queryFn: async () => {
      const res = await fetch(`/api/admin/couriers/${id}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'یافت نشد');
      return json;
    },
  });
  const pin = (loc.data ?? []).find((l) => l.courierId === id);

  return (
    <AdminPage num="۴" title="موقعیت سفیر" desc={courier.data?.fullName || '—'}>
      {courier.isError ? <AdminError text="این سفیر پیدا نشد." /> : null}
      <div className="card" style={{ height: 420, padding: 0, overflow: 'hidden' }}>
        {pin ? (
          <Map
            center={[pin.lat, pin.lng]}
            zoom={15}
            markers={[{ lat: pin.lat, lng: pin.lng, label: pin.orderNumber === 'آزاد' ? 'آزاد' : pin.orderNumber, icon: 'courier' }]}
          />
        ) : (
          <AdminEmpty text={loc.isLoading ? 'در حال بارگذاری نقشه…' : 'موقعیت زنده‌ای از این سفیر نیست.'} />
        )}
      </div>
      <div className="btn-row" style={{ marginTop: 16 }}>
        <Link className="btn btn-outline" href="/admin/map">نقشه همه سفیران</Link>
        <Link className="btn btn-outline" href={`/admin/couriers/${id}`}>جزئیات سفیر</Link>
      </div>
    </AdminPage>
  );
}
