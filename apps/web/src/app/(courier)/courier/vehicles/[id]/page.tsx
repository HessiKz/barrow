'use client';

import { use, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@/lib/motion/navigation';
import { CameraIcon, CheckIcon, PencilIcon, TrashIcon } from '@/components/icons/v2';
import { PageHeader } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Surface, ListRow } from '@/components/ui/surface';
import { VehicleIcon } from '@/components/ui/vehicle-icon';
import { Badge } from '@/components/ui/status-badge';
import { ErrorState } from '@/components/ui/states';
import { SkeletonPage } from '@/components/ui/skeleton';
import { Sheet } from '@/components/ui';
import { toast } from '@/components/ui/toast';
import { CaptureStudio, type CaptureStep } from '@/components/courier/CaptureStudio';
import { UploadMeter } from '@/components/courier/UploadMeter';
import { VehicleForm, vehicleToInput } from '@/components/courier/VehicleForm';
import { StepNotice, WhyNote } from '@/components/courier/CourierRegisterShell';
import {
  MAX_VEHICLE_PHOTOS,
  activateVehicle,
  deleteVehicle,
  deleteVehiclePhoto,
  getVehicle,
  tierLabel,
  updateVehicle,
  uploadVehiclePhoto,
  type VehicleInput,
} from '@/lib/courier/vehicles';
import { errorMessage, isApiError } from '@/lib/http/api';
import { persianDigits } from '@/lib/courier/jalali';
import styles from './detail.module.css';

const PHOTO_STEP: CaptureStep = {
  id: 'vehicle_photo',
  title: 'عکس وسیله',
  reason: 'عکس وسیله به سفارش‌دهنده و بررسی‌کننده نشان می‌دهد با چه وسیله‌ای بار جابه‌جا می‌شود.',
  hint: 'وسیله را کامل داخل کادر بگیرید.',
  shape: 'rect',
  facing: 'environment',
};

export default function CourierVehicleDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmPhoto, setConfirmPhoto] = useState<string | null>(null);
  const [studio, setStudio] = useState(false);
  const [replacing, setReplacing] = useState<string | null>(null);
  const [upload, setUpload] = useState<{ blob: Blob; pct: number; error?: string; replaceId?: string } | null>(null);
  const [actionError, setActionError] = useState('');

  const vehicleQ = useQuery({ queryKey: ['courier-vehicle', id], queryFn: () => getVehicle(id), retry: (n, e) => !(isApiError(e) && e.status === 404) && n < 2 });
  const v = vehicleQ.data;

  const refresh = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['courier-vehicle', id] }),
      qc.invalidateQueries({ queryKey: ['courier-vehicles'] }),
    ]);
  };

  const activate = useMutation({
    mutationFn: () => activateVehicle(id),
    onSuccess: async () => {
      setActionError('');
      toast.success('این وسیله فعال شد');
      await refresh();
    },
    onError: (e) => setActionError(errorMessage(e)),
  });

  const edit = useMutation({
    mutationFn: (input: VehicleInput) => updateVehicle(id, input),
    onSuccess: async () => {
      setEditing(false);
      toast.success('مشخصات ذخیره شد');
      await refresh();
    },
    onError: (e) => setActionError(errorMessage(e)),
  });

  const remove = useMutation({
    mutationFn: () => deleteVehicle(id),
    onSuccess: async () => {
      toast.success('وسیله حذف شد');
      await qc.invalidateQueries({ queryKey: ['courier-vehicles'] });
      router.replace('/courier/vehicles');
    },
    onError: (e) => {
      setConfirmDelete(false);
      setActionError(errorMessage(e));
    },
  });

  const removePhoto = useMutation({
    mutationFn: (photoId: string) => deleteVehiclePhoto(id, photoId),
    onSuccess: async () => {
      setConfirmPhoto(null);
      await refresh();
    },
    onError: (e) => {
      setConfirmPhoto(null);
      setActionError(errorMessage(e));
    },
  });

  const sendPhoto = async (blob: Blob, replaceId?: string) => {
    setActionError('');
    setUpload({ blob, pct: 0, replaceId });
    try {
      await uploadVehiclePhoto(id, blob, {
        replacePhotoId: replaceId,
        onProgress: (pct) => setUpload((u) => (u ? { ...u, pct } : u)),
      });
      setUpload(null);
      setReplacing(null);
      await refresh();
    } catch (e) {
      setUpload((u) => (u ? { ...u, pct: 0, error: errorMessage(e) } : u));
    }
  };

  if (vehicleQ.isPending) return <SkeletonPage />;
  if (vehicleQ.error || !v) {
    const notFound = isApiError(vehicleQ.error) && vehicleQ.error.status === 404;
    return (
      <>
        <PageHeader title="وسیله" backHref="/courier/vehicles" />
        <ErrorState
          error={notFound ? vehicleQ.error : vehicleQ.error ?? undefined}
          title={notFound ? 'این وسیله پیدا نشد' : undefined}
          description={notFound ? 'ممکن است حذف شده باشد. به فهرست گاراژ برگردید.' : undefined}
          onRetry={notFound ? undefined : () => void vehicleQ.refetch()}
        />
      </>
    );
  }

  const canAddPhoto = v.photos.length < MAX_VEHICLE_PHOTOS;

  return (
    <>
      <PageHeader title={v.title} backHref="/courier/vehicles" />
      <div className={`${styles.body} ui-stagger`}>
        <section className={styles.hero}>
          <VehicleIcon tier={v.tier} size={112} state={v.isActive ? 'selected' : 'idle'} title={`${tierLabel(v.tier)} ${v.title}`} transitionName={`vehicle-${v.id}`} />
          <div className={styles.heroText}>
            <span className={styles.tier}>{tierLabel(v.tier)}</span>
            <h2>{v.title}</h2>
            {v.isActive ? <Badge tone="green">وسیلهٔ فعال</Badge> : null}
          </div>
        </section>

        {actionError ? <StepNotice>{actionError}</StepNotice> : null}

        <Surface title="وضعیت" className={styles.surface}>
          {v.isActive ? (
            <ListRow
              leading={<CheckIcon size={20} />}
              title="این وسیله فعال است"
              subtitle="سفارش‌ها بر اساس همین وسیله به شما پیشنهاد می‌شوند."
            />
          ) : (
            <ListRow
              title="این وسیله فعال نیست"
              subtitle="با فعال کردن، سفارش‌های مربوط به این وسیله به شما پیشنهاد می‌شود."
              trailing={
                <Button size="md" variant="secondary" loading={activate.isPending} onClick={() => activate.mutate()}>
                  فعال کردن
                </Button>
              }
            />
          )}
        </Surface>

        <Surface title="مشخصات" className={styles.surface} action={
          <Button size="md" variant="ghost" icon={<PencilIcon size={18} />} onClick={() => setEditing(true)}>
            ویرایش
          </Button>
        }>
          <ListRow title="نوع" trailing={tierLabel(v.tier)} />
          <ListRow title="رنگ" trailing={v.color || '—'} />
          <ListRow title="ظرفیت بار" trailing={v.capacityKg ? `${persianDigits(v.capacityKg)} کیلوگرم` : 'ثبت نشده'} />
          {v.notes ? <ListRow title="توضیحات" subtitle={v.notes} /> : null}
        </Surface>

        <Surface
          title={`عکس‌ها (${persianDigits(v.photos.length)} از ${persianDigits(MAX_VEHICLE_PHOTOS)})`}
          className={styles.surface}
          padded
        >
          <WhyNote>عکس واضح از وسیله کمک می‌کند بررسی‌کننده و سفارش‌دهنده آن را بشناسند.</WhyNote>
          {v.photos.length === 0 ? <p className={styles.noPhoto}>هنوز عکسی ثبت نشده است.</p> : null}
          <ul className={styles.photos}>
            {v.photos.map((p, i) => (
              <li key={p.id} className={styles.photo}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt={`عکس ${persianDigits(i + 1)} از ${v.title}`} />
                <div className={styles.photoActions}>
                  <button
                    type="button"
                    className={styles.photoBtn}
                    onClick={() => {
                      setReplacing(p.id);
                      setStudio(true);
                    }}
                  >
                    جایگزینی
                  </button>
                  <button type="button" className={`${styles.photoBtn} ${styles.photoDanger}`} onClick={() => setConfirmPhoto(p.id)}>
                    حذف
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {upload ? (
            <UploadMeter
              value={upload.pct}
              label="در حال ارسال عکس…"
              error={upload.error}
              onRetry={() => void sendPhoto(upload.blob, upload.replaceId)}
            />
          ) : null}
          {canAddPhoto ? (
            <Button
              variant="outline"
              size="lg"
              block
              icon={<CameraIcon size={18} />}
              disabled={Boolean(upload && !upload.error)}
              onClick={() => {
                setReplacing(null);
                setStudio(true);
              }}
            >
              افزودن عکس
            </Button>
          ) : (
            <p className={styles.noPhoto}>برای هر وسیله حداکثر ۶ عکس می‌توان ثبت کرد. برای افزودن، یک عکس را جایگزین کنید.</p>
          )}
        </Surface>

        <div className={styles.danger}>
          <Button variant="danger-ghost" size="lg" block icon={<TrashIcon size={18} />} onClick={() => setConfirmDelete(true)} disabled={v.isActive}>
            حذف این وسیله
          </Button>
          {v.isActive ? <p className={styles.small}>وسیلهٔ فعال را نمی‌توان حذف کرد. اول وسیلهٔ دیگری را فعال کنید.</p> : null}
        </div>
      </div>

      <Sheet open={editing} onClose={() => setEditing(false)} title="ویرایش وسیله" snapPoints={[0.92]}>
        <div className={styles.sheetBody}>
          <VehicleForm
            initial={vehicleToInput(v)}
            submitLabel="ذخیره مشخصات"
            busy={edit.isPending}
            error={edit.error ? errorMessage(edit.error) : undefined}
            onSubmit={(input) => edit.mutate(input)}
          />
        </div>
      </Sheet>

      <CaptureStudio
        open={studio}
        steps={[PHOTO_STEP]}
        onClose={() => {
          setStudio(false);
          setReplacing(null);
        }}
        onComplete={(files) => {
          const blob = files.vehicle_photo;
          if (blob) void sendPhoto(blob, replacing ?? undefined);
        }}
      />

      <ConfirmDialog
        open={confirmPhoto !== null}
        onClose={() => setConfirmPhoto(null)}
        onConfirm={() => confirmPhoto && removePhoto.mutate(confirmPhoto)}
        title="این عکس حذف شود؟"
        description="بعد از حذف، این عکس دیگر در گاراژ نمایش داده نمی‌شود."
        confirmLabel="حذف عکس"
        danger
        loading={removePhoto.isPending}
      />
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => remove.mutate()}
        title="این وسیله حذف شود؟"
        description={`«${v.title}» و همهٔ عکس‌هایش از گاراژ پاک می‌شود.`}
        confirmLabel="حذف وسیله"
        danger
        loading={remove.isPending}
      />
    </>
  );
}
