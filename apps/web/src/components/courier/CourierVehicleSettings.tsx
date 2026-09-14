'use client';

import { useMemo, useState } from 'react';
import { CaptureStudio, type CaptureStep } from '@/components/courier/CaptureStudio';
import { UploadMeter } from '@/components/courier/UploadMeter';
import { extensionForBlob, kycErrorFa, uploadKycMedia } from '@/lib/courier/kyc-media';

const TIERS: { key: string; label: string }[] = [
  { key: 'four_wheel', label: 'گاری' },
  { key: 'hand_cart', label: 'چرخ‌دستی' },
  { key: 'two_wheel', label: 'دوچرخه' },
  { key: 'on_foot', label: 'پیاده' },
];

function labelFor(tier?: string | null) {
  return TIERS.find((t) => t.key === tier)?.label ?? 'وسیله';
}

export function CourierVehicleSettings({
  tier,
  photoUrl,
  notes,
}: {
  tier?: string | null;
  photoUrl?: string | null;
  notes?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [studio, setStudio] = useState(false);
  const [currentPhoto, setCurrentPhoto] = useState(photoUrl && photoUrl !== 'draft' ? photoUrl : '');
  const [currentNotes, setCurrentNotes] = useState(notes ?? '');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const needsPhoto = tier !== 'on_foot';

  const steps: CaptureStep[] = useMemo(
    () => [
      {
        id: 'vehicle',
        title: `عکس جدید ${labelFor(tier)}`,
        hint: 'وسیله را کامل در کادر قرار دهید',
        shape: 'rect',
        facing: 'environment',
      },
    ],
    [tier],
  );

  const saveNotes = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/courier/kyc/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'vehicle', notes: currentNotes, dataBase64: '' }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? 'ذخیره مشخصات ناموفق بود');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطا');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" className="settings-row" onClick={() => setOpen(true)} style={{ width: '100%', background: 'none', border: 'none', font: 'inherit', textAlign: 'right' }}>
        <div className="settings-row-text">عکس و نوع وسیله</div>
        <div style={{ color: 'var(--ink-500)', fontWeight: 700, fontSize: '0.78rem', marginInlineEnd: 6 }}>{labelFor(tier)}</div>
        <div className="chev">‹</div>
      </button>

      {open ? (
        <div className="bx-vehset-ov" onClick={() => setOpen(false)}>
          <div className="bx-vehset" onClick={(e) => e.stopPropagation()} dir="rtl">
            <div className="bx-vehset-kicker">وسیله فعالیت</div>
            <h3>تغییر عکس {labelFor(tier)}</h3>
            <p>برای کار با وسیله جدید باید عکس به‌روز آن را ثبت کنید تا در بررسی مدیریت دیده شود.</p>
            {error ? (
              <UploadMeter value={progress} label="" error={error} />
            ) : busy ? (
              <UploadMeter value={progress} label="در حال ارسال عکس وسیله…" />
            ) : null}
            <div className="bx-vehset-photo">
              {currentPhoto ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={currentPhoto} alt="" />
              ) : (
                <span>عکسی ثبت نشده</span>
              )}
            </div>
            {needsPhoto ? (
              <button type="button" className="bx-slot-cta" onClick={() => setStudio(true)}>
                {currentPhoto ? 'تغییر عکس وسیله' : 'ثبت عکس وسیله'}
              </button>
            ) : (
              <div className="bx-creg-hint">فعالیت پیاده نیاز به عکس وسیله ندارد.</div>
            )}
            <label className="bx-auth-label" htmlFor="vehset-notes" style={{ marginTop: 14, display: 'block' }}>
              مشخصات وسیله
            </label>
            <textarea
              id="vehset-notes"
              className="bx-veh-notes"
              rows={2}
              value={currentNotes}
              onChange={(e) => setCurrentNotes(e.target.value)}
              placeholder="رنگ، برند یا توضیح کوتاه"
            />
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="bx-slot-cta ghost" onClick={() => setOpen(false)}>بستن</button>
              <button type="button" className="bx-slot-cta" disabled={busy} onClick={() => void saveNotes()}>
                {busy ? 'در حال ذخیره…' : 'ذخیره مشخصات'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <CaptureStudio
        open={studio}
        steps={steps}
        onClose={() => setStudio(false)}
        onComplete={(files) => {
          setStudio(false);
          const blob = files.vehicle;
          if (!blob) return;
          setBusy(true);
          setError('');
          setProgress(4);
          void uploadKycMedia({
            kind: 'vehicle',
            blob,
            filename: `vehicle.${extensionForBlob(blob)}`,
            notes: currentNotes,
            onProgress: setProgress,
          })
            .then(({ url }) => {
              setCurrentPhoto(url);
              setProgress(100);
            })
            .catch((e) => setError(kycErrorFa(e)))
            .finally(() => setBusy(false));
        }}
      />

      <style>{`
        .bx-vehset-ov {
          position: fixed; inset: 0; z-index: 70; background: color-mix(in srgb, #12354d 45%, transparent);
          backdrop-filter: blur(8px); display: grid; place-items: center; padding: 18px;
        }
        .bx-vehset {
          width: min(400px, 100%); background: var(--cream-50); border-radius: 22px; padding: 18px;
          border: 1px solid var(--cream-200);
        }
        .bx-vehset-kicker { font-size: .68rem; font-weight: 800; color: var(--accent-600); }
        .bx-vehset h3 { margin: 4px 0 8px; font-size: 1.05rem; }
        .bx-vehset p { margin: 0 0 12px; font-size: .78rem; color: var(--ink-500); line-height: 1.6; }
        .bx-vehset-photo {
          height: 150px; border-radius: 16px; overflow: hidden; background: var(--cream-100);
          display: grid; place-items: center; margin-bottom: 12px; color: var(--ink-300); font-weight: 800;
        }
        .bx-vehset-photo img { width: 100%; height: 100%; object-fit: cover; }
        .bx-veh-notes {
          width: 100%; box-sizing: border-box; border-radius: 12px; border: 1.5px solid var(--cream-300);
          background: var(--cream-50); padding: 10px 12px; font-family: inherit; font-size: .82rem;
          color: var(--ink-900); margin: 6px 0 12px; resize: vertical;
        }
        .bx-slot-cta {
          border: none; border-radius: 14px; padding: 11px 14px; cursor: pointer;
          background: var(--accent-600); color: var(--cream-50); font-family: inherit; font-weight: 800; font-size: .8rem;
        }
        .bx-slot-cta.ghost {
          background: var(--cream-100); color: var(--accent-600);
        }
      `}</style>
    </>
  );
}
