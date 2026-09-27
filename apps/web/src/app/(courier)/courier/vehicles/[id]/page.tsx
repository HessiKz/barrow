'use client';

import { use, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@/lib/motion/navigation';
import { AppHeader } from '@/components/snapp/AppHeader';
import { Sheet } from '@/components/shared/Sheet';
import { UploadMeter } from '@/components/courier/UploadMeter';
import { VehicleForm, vehicleToInput } from '@/components/courier/VehicleForm';
import { TierIcon } from '@/components/icons/TierIcon';
import {
  MAX_VEHICLE_PHOTOS,
  activateVehicle,
  deleteVehicle,
  deleteVehiclePhoto,
  getVehicle,
  tierLabel,
  updateVehicle,
  uploadVehiclePhoto,
  type Vehicle,
  type VehicleInput,
} from '@/lib/courier/vehicles';

export default function VehicleDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const replaceTarget = useRef<string | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [viewer, setViewer] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const key = ['courier-vehicle', id];
  const { data: vehicle, isLoading, error } = useQuery({ queryKey: key, queryFn: () => getVehicle(id) });

  const apply = (v: Vehicle) => {
    qc.setQueryData(key, v);
    void qc.invalidateQueries({ queryKey: ['courier-vehicles'] });
  };

  const save = useMutation({
    mutationFn: (input: VehicleInput) => updateVehicle(id, input),
    onSuccess: (v) => {
      apply(v);
      setEditing(false);
    },
  });
  const activate = useMutation({
    mutationFn: () => activateVehicle(id),
    onSuccess: (v) => {
      apply(v);
      void qc.invalidateQueries({ queryKey: ['auth-me'] });
      void qc.invalidateQueries({ queryKey: ['orders-available'] });
    },
  });
  const remove = useMutation({
    mutationFn: () => deleteVehicle(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['courier-vehicles'] });
      router.replace('/courier/vehicles');
    },
  });
  const removePhoto = useMutation({
    mutationFn: (photoId: string) => deleteVehiclePhoto(id, photoId),
    onSuccess: apply,
  });
  const upload = useMutation({
    mutationFn: (file: File) =>
      uploadVehiclePhoto(id, file, { replacePhotoId: replaceTarget.current, onProgress: setProgress }),
    onMutate: () => {
      setUploadError('');
      setProgress(4);
    },
    onSuccess: (v) => {
      apply(v);
      setProgress(100);
    },
    onError: (e) => setUploadError(e instanceof Error ? e.message : 'ارسال عکس ناموفق بود'),
    onSettled: () => {
      replaceTarget.current = undefined;
    },
  });

  const pickPhoto = (replacePhotoId?: string) => {
    replaceTarget.current = replacePhotoId;
    fileRef.current?.click();
  };

  if (isLoading) {
    return (
      <>
        <AppHeader title="وسیله" brand={false} backHref="/courier/vehicles" />
        <div className="bx-page">
          <div className="bx-vhero is-skeleton" />
        </div>
      </>
    );
  }
  if (error || !vehicle) {
    return (
      <>
        <AppHeader title="وسیله" brand={false} backHref="/courier/vehicles" />
        <div className="bx-page">
          <div className="bx-empty">{error ? (error as Error).message : 'وسیله پیدا نشد'}</div>
        </div>
      </>
    );
  }

  const cover = vehicle.photos[0]?.url;
  const canAddPhoto = vehicle.photos.length < MAX_VEHICLE_PHOTOS;
  const actionError =
    (activate.isError && (activate.error as Error).message) ||
    (remove.isError && (remove.error as Error).message) ||
    (removePhoto.isError && (removePhoto.error as Error).message) ||
    '';

  return (
    <>
      <AppHeader title={vehicle.title || tierLabel(vehicle.tier)} brand={false} backHref="/courier/vehicles" />
      <div className="bx-page bx-stagger">
        <section className="bx-vhero">
          {cover ? (
            <button type="button" className="bx-vhero-img" onClick={() => setViewer(cover)} aria-label="نمایش عکس">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={cover} alt="" />
            </button>
          ) : (
            <div className="bx-vhero-art">
              <TierIcon tier={vehicle.tier} size={112} />
            </div>
          )}
          <div className="bx-vhero-meta">
            <span className="bx-badge">{tierLabel(vehicle.tier)}</span>
            {vehicle.isActive ? <span className="bx-badge bx-badge-ok">وسیلهٔ فعال</span> : null}
          </div>
        </section>

        {!vehicle.isActive ? (
          <button type="button" className="bx-btn" disabled={activate.isPending} onClick={() => activate.mutate()}>
            {activate.isPending ? 'در حال فعال‌سازی…' : 'فعال کن؛ با این وسیله کار می‌کنم'}
          </button>
        ) : null}
        {actionError ? <div className="bx-inline-error">{actionError}</div> : null}

        <div className="bx-section-title">
          <span>عکس‌ها</span>
          <span className="bx-section-hint">
            {vehicle.photos.length.toLocaleString('fa-IR')} از {MAX_VEHICLE_PHOTOS.toLocaleString('fa-IR')}
          </span>
        </div>
        {upload.isPending || uploadError ? (
          <UploadMeter value={progress} label="در حال ارسال عکس…" error={uploadError || undefined} />
        ) : null}
        <div className="bx-vphotos">
          {vehicle.photos.map((p) => (
            <figure key={p.id} className="bx-vphoto">
              <button type="button" className="bx-vphoto-img" onClick={() => setViewer(p.url)} aria-label="بزرگ‌نمایی عکس">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt="" loading="lazy" />
              </button>
              <figcaption>
                <button type="button" onClick={() => pickPhoto(p.id)} disabled={upload.isPending}>
                  تغییر عکس
                </button>
                <button
                  type="button"
                  className="is-danger"
                  onClick={() => removePhoto.mutate(p.id)}
                  disabled={removePhoto.isPending}
                  aria-label="حذف عکس"
                >
                  حذف
                </button>
              </figcaption>
            </figure>
          ))}
          {canAddPhoto ? (
            <button type="button" className="bx-vphoto bx-vphoto-add" onClick={() => pickPhoto()} disabled={upload.isPending}>
              <span aria-hidden="true">+</span>
              افزودن عکس
            </button>
          ) : null}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) upload.mutate(file);
          }}
        />

        <div className="bx-section-title">
          <span>مشخصات</span>
          <button type="button" className="bx-link-btn" onClick={() => setEditing(true)}>
            ویرایش
          </button>
        </div>
        <dl className="bx-spec-list">
          <div>
            <dt>نوع</dt>
            <dd>{tierLabel(vehicle.tier)}</dd>
          </div>
          <div>
            <dt>نام</dt>
            <dd>{vehicle.title || '—'}</dd>
          </div>
          <div>
            <dt>رنگ</dt>
            <dd>{vehicle.color || '—'}</dd>
          </div>
          <div>
            <dt>ظرفیت بار</dt>
            <dd>{vehicle.capacityKg ? `${vehicle.capacityKg.toLocaleString('fa-IR')} کیلو` : '—'}</dd>
          </div>
          <div>
            <dt>توضیحات</dt>
            <dd>{vehicle.notes || '—'}</dd>
          </div>
          <div>
            <dt>ثبت شده</dt>
            <dd>{new Date(vehicle.createdAt).toLocaleDateString('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' })}</dd>
          </div>
        </dl>

        {!vehicle.isActive ? (
          confirmDelete ? (
            <div className="bx-confirm">
              <span>این وسیله و عکس‌هایش حذف شود؟</span>
              <button type="button" className="bx-btn bx-btn-ghost" onClick={() => setConfirmDelete(false)}>
                انصراف
              </button>
              <button type="button" className="bx-btn is-danger" disabled={remove.isPending} onClick={() => remove.mutate()}>
                حذف
              </button>
            </div>
          ) : (
            <button type="button" className="bx-btn bx-btn-ghost is-danger" onClick={() => setConfirmDelete(true)}>
              حذف وسیله
            </button>
          )
        ) : null}
      </div>

      <Sheet open={editing} onClose={() => setEditing(false)} title="ویرایش مشخصات">
        <VehicleForm
          key={editing ? vehicle.updatedAt : 'closed'}
          initial={vehicleToInput(vehicle)}
          submitLabel="ذخیره تغییرات"
          busy={save.isPending}
          error={save.isError ? (save.error as Error).message : undefined}
          onSubmit={(input) => save.mutate(input)}
        />
      </Sheet>

      {viewer ? (
        <button type="button" className="bx-lightbox" onClick={() => setViewer(null)} aria-label="بستن">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={viewer} alt="" />
        </button>
      ) : null}
    </>
  );
}
