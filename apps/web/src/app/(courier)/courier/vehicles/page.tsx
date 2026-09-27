'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@/lib/motion/navigation';
import { AppHeader } from '@/components/snapp/AppHeader';
import { Sheet } from '@/components/shared/Sheet';
import { VehicleForm, vehicleToInput } from '@/components/courier/VehicleForm';
import { TierIcon } from '@/components/icons/TierIcon';
import { createVehicle, listVehicles, tierLabel, type VehicleInput } from '@/lib/courier/vehicles';

export default function CourierGarage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const { data: vehicles, isLoading, error } = useQuery({ queryKey: ['courier-vehicles'], queryFn: listVehicles });

  const create = useMutation({
    mutationFn: (input: VehicleInput) => createVehicle(input),
    onSuccess: (v) => {
      void qc.invalidateQueries({ queryKey: ['courier-vehicles'] });
      void qc.invalidateQueries({ queryKey: ['auth-me'] });
      setAdding(false);
      router.push(`/courier/vehicles/${v.id}`);
    },
  });

  return (
    <>
      <AppHeader title="گاراژ من" brand={false} backHref="/courier/profile" />
      <div className="bx-page bx-stagger">
        <p className="bx-page-lead">
          وسیله‌هایی که با آن‌ها بار می‌بری را اینجا نگه دار. سفارش‌ها بر اساس وسیلهٔ <strong>فعال</strong> به تو پیشنهاد
          می‌شوند.
        </p>

        {isLoading ? (
          <div className="bx-garage-grid">
            {[0, 1].map((i) => (
              <div key={i} className="bx-vcard is-skeleton" />
            ))}
          </div>
        ) : error ? (
          <div className="bx-empty">{(error as Error).message}</div>
        ) : (
          <div className="bx-garage-grid">
            {(vehicles ?? []).map((v) => {
              const cover = v.photos[0]?.url;
              return (
                <Link key={v.id} href={`/courier/vehicles/${v.id}`} className={`bx-vcard${v.isActive ? ' is-active' : ''}`}>
                  <div className="bx-vcard-cover">
                    {cover ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={cover} alt="" loading="lazy" />
                    ) : (
                      <TierIcon tier={v.tier} size={72} />
                    )}
                    {v.isActive ? <span className="bx-vcard-flag">فعال</span> : null}
                    {v.photos.length > 0 ? (
                      <span className="bx-vcard-count">{v.photos.length.toLocaleString('fa-IR')} عکس</span>
                    ) : null}
                  </div>
                  <div className="bx-vcard-body">
                    <strong>{v.title || tierLabel(v.tier)}</strong>
                    <small>
                      {tierLabel(v.tier)}
                      {v.color ? ` · ${v.color}` : ''}
                      {v.capacityKg ? ` · تا ${v.capacityKg.toLocaleString('fa-IR')} کیلو` : ''}
                    </small>
                  </div>
                </Link>
              );
            })}
            <button type="button" className="bx-vcard bx-vcard-add" onClick={() => setAdding(true)}>
              <span className="bx-vcard-add-icon" aria-hidden="true">+</span>
              <strong>افزودن وسیله</strong>
              <small>گاری، چرخ‌دستی، دوچرخه یا پیاده</small>
            </button>
          </div>
        )}
      </div>

      <Sheet open={adding} onClose={() => setAdding(false)} title="وسیلهٔ جدید">
        <VehicleForm
          key={adding ? 'open' : 'closed'}
          initial={vehicleToInput(null)}
          submitLabel="ثبت وسیله"
          busy={create.isPending}
          error={create.isError ? (create.error as Error).message : undefined}
          onSubmit={(input) => create.mutate(input)}
        />
      </Sheet>
    </>
  );
}
