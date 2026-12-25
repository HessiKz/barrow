'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@/lib/motion/navigation';
import { PlusIcon } from '@/components/icons/v2';
import { PageHeader } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import { ListRow, Surface } from '@/components/ui/surface';
import { VehicleIcon } from '@/components/ui/vehicle-icon';
import { Badge } from '@/components/ui/status-badge';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { SkeletonList } from '@/components/ui/skeleton';
import { Sheet } from '@/components/ui';
import { VehicleForm, vehicleToInput } from '@/components/courier/VehicleForm';
import { createVehicle, listVehicles, tierLabel, MAX_VEHICLE_PHOTOS, type VehicleInput } from '@/lib/courier/vehicles';
import { persianDigits } from '@/lib/courier/jalali';
import { errorMessage } from '@/lib/http/api';
import { toast } from '@/components/ui/toast';
import styles from './vehicles.module.css';

export default function CourierGarage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const vehiclesQ = useQuery({ queryKey: ['courier-vehicles'], queryFn: listVehicles });
  const vehicles = vehiclesQ.data;

  const create = useMutation({
    mutationFn: (input: VehicleInput) => createVehicle(input),
    onSuccess: async (v) => {
      await qc.invalidateQueries({ queryKey: ['courier-vehicles'] });
      await qc.invalidateQueries({ queryKey: ['auth-me'] });
      toast.success('وسیله ثبت شد');
      setAdding(false);
      router.push(`/courier/vehicles/${v.id}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <>
      <PageHeader
        title="گاراژ من"
        backHref="/courier/profile"
        actions={
          <Button size="md" variant="secondary" icon={<PlusIcon size={18} />} onClick={() => setAdding(true)}>
            افزودن
          </Button>
        }
      />
      <div className={`${styles.body} ui-stagger`}>
        <p className={styles.lead}>
          وسیله‌هایی که با آن بار می‌برید اینجا هستند. سفارش‌ها بر اساس <strong>وسیلهٔ فعال</strong> به شما پیشنهاد می‌شوند. فقط یک وسیله می‌تواند فعال باشد.
        </p>

        {vehiclesQ.isPending ? (
          <SkeletonList rows={3} />
        ) : vehiclesQ.error ? (
          <ErrorState error={vehiclesQ.error} onRetry={() => void vehiclesQ.refetch()} />
        ) : !vehicles?.length ? (
          <EmptyState
            title="هنوز وسیله‌ای ثبت نکرده‌اید"
            description="اولین وسیله‌تان را اضافه کنید تا سفارش‌های مناسب آن به شما برسد."
            action={
              <Button size="lg" onClick={() => setAdding(true)} icon={<PlusIcon size={18} />}>
                افزودن وسیله
              </Button>
            }
          />
        ) : (
          <Surface className={styles.surface}>
            {vehicles.map((v) => (
              <ListRow
                key={v.id}
                href={`/courier/vehicles/${v.id}`}
                leading={<VehicleIcon tier={v.tier} size={56} state={v.isActive ? 'selected' : 'idle'} />}
                title={
                  <span className={styles.titleLine}>
                    {v.title}
                    {v.isActive ? <Badge tone="green">فعال</Badge> : null}
                  </span>
                }
                subtitle={`${tierLabel(v.tier)} · ${persianDigits(v.photos.length)} از ${persianDigits(MAX_VEHICLE_PHOTOS)} عکس`}
              />
            ))}
          </Surface>
        )}
      </div>

      <Sheet open={adding} onClose={() => setAdding(false)} title="وسیلهٔ جدید" snapPoints={[0.92]} initialSnap={0}>
        <div className={styles.sheetBody}>
          <VehicleForm
            initial={vehicleToInput(null)}
            submitLabel="ثبت وسیله"
            busy={create.isPending}
            error={create.error ? errorMessage(create.error) : undefined}
            onSubmit={(input) => create.mutate(input)}
          />
        </div>
      </Sheet>
    </>
  );
}
