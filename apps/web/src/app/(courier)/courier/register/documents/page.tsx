'use client';

import { useRouter } from '@/lib/motion/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import {
  CourierRegisterStepper,
  courierRegShellCss,
} from '@/components/courier/CourierRegisterShell';
import { CaptureStudio, type CaptureStep } from '@/components/courier/CaptureStudio';
import { UploadMeter } from '@/components/courier/UploadMeter';
import { loadCourierKycDraft, saveCourierKycDraft } from '@/lib/courier/kyc-draft';
import {
  extensionForBlob,
  kycErrorFa,
  livenessScript,
  uploadKycMedia,
} from '@/lib/courier/kyc-media';

gsap.registerPlugin(useGSAP);

type SlotId = 'selfie' | 'id' | 'liveness' | 'vehicle';

type SlotUi = {
  progress: number;
  phase: 'idle' | 'working' | 'done' | 'error';
  message: string;
};

const idleSlot: SlotUi = { progress: 0, phase: 'idle', message: '' };

type StudioKind = SlotId | null;

type IdPack = {
  front?: string;
  back?: string;
  birth?: string;
};

function tierLabel(tier?: string) {
  switch (tier) {
    case 'four_wheel':
      return 'گاری';
    case 'hand_cart':
      return 'چرخ‌دستی';
    case 'two_wheel':
      return 'دوچرخه';
    default:
      return 'پیاده';
  }
}

export default function CourierDocuments() {
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [tier, setTier] = useState<string>('two_wheel');
  const [idPack, setIdPack] = useState<IdPack>({});
  const [selfie, setSelfie] = useState<string | undefined>();
  const [liveness, setLiveness] = useState<string | undefined>();
  const [vehicle, setVehicle] = useState<string | undefined>();
  const [vehicleNotes, setVehicleNotes] = useState('');
  const [studio, setStudio] = useState<StudioKind>(null);
  const [slots, setSlots] = useState<Record<SlotId, SlotUi>>({
    selfie: idleSlot,
    id: idleSlot,
    liveness: idleSlot,
    vehicle: idleSlot,
  });
  const [loading, setLoading] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const needsVehicle = tier !== 'on_foot';

  useEffect(() => {
    const draft = loadCourierKycDraft();
    if (!draft?.fullName) {
      router.replace('/courier/register/kyc');
      return;
    }
    setFullName(draft.fullName);
    setTier(draft.tier);
    setIdPack({
      front: draft.nationalIdPhotoUrl || undefined,
      back: draft.nationalIdBackUrl || undefined,
      birth: draft.birthCertPhotoUrl || undefined,
    });
    setSelfie(draft.selfiePhotoUrl || undefined);
    setLiveness(draft.livenessVideoUrl || undefined);
    setVehicle(draft.vehiclePhotoUrl || undefined);
    setVehicleNotes(draft.vehicleNotes || '');
  }, [router]);

  useGSAP(
    () => {
      const cards = rootRef.current?.querySelectorAll('.bx-slot');
      if (!cards?.length) return;
      gsap.fromTo(
        cards,
        { y: 18, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.45, stagger: 0.08, ease: 'power3.out' },
      );
    },
    { scope: rootRef, dependencies: [fullName] },
  );

  const idSteps: CaptureStep[] = useMemo(
    () => [
      {
        id: 'national_id',
        title: 'روی کارت ملی',
        hint: 'کارت را داخل کادر مستطیلی نگه دارید · نور یکنواخت · بدون بازتاب',
        shape: 'rect',
        facing: 'environment',
      },
      {
        id: 'national_id_back',
        title: 'پشت کارت ملی',
        hint: 'سمت پشت کارت را کامل در کادر قرار دهید',
        shape: 'rect',
        facing: 'environment',
      },
      {
        id: 'birth_cert',
        title: 'صفحه اول شناسنامه',
        hint: 'صفحه مشخصات شناسنامه را بدون تا و سایه ثبت کنید',
        shape: 'rect',
        facing: 'environment',
      },
    ],
    [],
  );

  const selfieSteps: CaptureStep[] = useMemo(
    () => [
      {
        id: 'selfie',
        title: 'تصویر کاربری',
        hint: 'صورت در دایره باشد · بدون عینک دودی و ماسک · نگاه به دوربین',
        shape: 'circle',
        facing: 'user',
      },
    ],
    [],
  );

  const liveSteps: CaptureStep[] = useMemo(
    () => [
      {
        id: 'liveness',
        title: 'ویدئوی کوتاه احراز',
        hint: 'حداقل ۱۰ و حداکثر ۱۵ ثانیه · متن زیر را با صدای واضح بخوانید',
        shape: 'video',
        facing: 'user',
        script: livenessScript(fullName),
      },
    ],
    [fullName],
  );

  const vehicleSteps: CaptureStep[] = useMemo(
    () => [
      {
        id: 'vehicle',
        title: `عکس ${tierLabel(tier)}`,
        hint: 'وسیله را کامل در کادر قرار دهید تا برای سفارش‌ها قابل تشخیص باشد',
        shape: 'rect',
        facing: 'environment',
      },
    ],
    [tier],
  );

  const studioSteps = studio === 'id'
    ? idSteps
    : studio === 'selfie'
      ? selfieSteps
      : studio === 'liveness'
        ? liveSteps
        : studio === 'vehicle'
          ? vehicleSteps
          : [];

  const patchSlot = (id: SlotId, next: Partial<SlotUi>) => {
    setSlots((prev) => ({ ...prev, [id]: { ...prev[id], ...next } }));
  };

  const uploadBlobs = async (files: Record<string, Blob>, slot: SlotId) => {
    patchSlot(slot, { phase: 'working', progress: 4, message: 'در حال آماده‌سازی فایل…' });
    const entries = Object.entries(files);
    try {
      for (let i = 0; i < entries.length; i++) {
        const [kind, blob] = entries[i];
        const ext = extensionForBlob(blob, kind === 'liveness' ? 'webm' : 'jpg');
        const { url } = await uploadKycMedia({
          kind,
          blob,
          filename: `${kind}.${ext}`,
          notes: kind === 'vehicle' ? vehicleNotes : undefined,
          onProgress: (pct) => {
            const overall = ((i + pct / 100) / entries.length) * 100;
            patchSlot(slot, {
              phase: 'working',
              progress: overall,
              message: pct < 12 ? 'در حال فشرده‌سازی…' : 'در حال ارسال…',
            });
          },
        });
        if (kind === 'national_id') {
          setIdPack((p) => ({ ...p, front: url }));
          saveCourierKycDraft({ nationalIdPhotoUrl: url });
        } else if (kind === 'national_id_back') {
          setIdPack((p) => ({ ...p, back: url }));
          saveCourierKycDraft({ nationalIdBackUrl: url });
        } else if (kind === 'birth_cert') {
          setIdPack((p) => ({ ...p, birth: url }));
          saveCourierKycDraft({ birthCertPhotoUrl: url });
        } else if (kind === 'selfie') {
          setSelfie(url);
          saveCourierKycDraft({ selfiePhotoUrl: url });
        } else if (kind === 'liveness') {
          setLiveness(url);
          saveCourierKycDraft({ livenessVideoUrl: url });
        } else if (kind === 'vehicle') {
          setVehicle(url);
          saveCourierKycDraft({ vehiclePhotoUrl: url, vehicleNotes });
        }
      }
      patchSlot(slot, { phase: 'done', progress: 100, message: 'ارسال شد' });
    } catch (e) {
      patchSlot(slot, { phase: 'error', progress: 0, message: kycErrorFa(e) });
    }
  };

  const saveNotes = async () => {
    saveCourierKycDraft({ vehicleNotes });
    if (!vehicle) return;
    try {
      await fetch('/api/courier/kyc/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'vehicle', notes: vehicleNotes, dataBase64: '' }),
      });
    } catch {
      /* photo remains; notes retry on next upload */
    }
  };

  const idDone = Boolean(idPack.front && idPack.back && idPack.birth);
  const ready = idDone && Boolean(selfie) && Boolean(liveness) && (!needsVehicle || Boolean(vehicle));

  const continueNext = () => {
    if (!ready) {
      if (!selfie) patchSlot('selfie', { phase: 'error', message: 'تصویر کاربری را با دوربین همین صفحه ثبت کنید' });
      if (!idDone) patchSlot('id', { phase: 'error', message: 'سه شات کارت و شناسنامه را کامل کنید' });
      if (!liveness) patchSlot('liveness', { phase: 'error', message: 'ویدئوی احراز را ضبط کنید' });
      if (needsVehicle && !vehicle) patchSlot('vehicle', { phase: 'error', message: 'عکس وسیله را ثبت کنید' });
      return;
    }
    setLoading(true);
    router.push('/courier/register/terms');
  };

  return (
    <main className="bx-creg" dir="rtl">
      <header className="bx-creg-top">
        <button type="button" className="bx-creg-back" onClick={() => router.push('/courier/register/kyc')} aria-label="بازگشت">
          ‹
        </button>
        <span>بارگذاری مدارک</span>
        <span style={{ width: 36 }} />
      </header>

      <div ref={rootRef} className="bx-creg-body">
        <span className="bx-creg-kicker">گام ۲ از ۳ · مدارک هویتی</span>
        <CourierRegisterStepper current={2} />

        <h1 className="bx-creg-title">استودیوی احراز هویت</h1>
        <p className="bx-creg-lead">
          هر مدرک با دوربین بارو ثبت می‌شود. فایل‌ها روی همین گوشی فشرده می‌شوند تا ارسال سبک باشد.
        </p>

        <section className="bx-slot bx-slot-avatar">
          <div className="bx-slot-copy">
            <div className="bx-slot-kicker">نمایش برای فرستنده</div>
            <h2>تصویر کاربری</h2>
            <p>صورت واضح، بدون عینک دودی و ماسک. این عکس کنار نام شما روی سفارش دیده می‌شود.</p>
            <button type="button" className="bx-slot-cta" disabled={slots.selfie.phase === 'working'} onClick={() => setStudio('selfie')}>
              {selfie ? 'گرفتن دوباره' : 'باز کردن دوربین دایره‌ای'}
            </button>
            {slots.selfie.phase !== 'idle' ? (
              <UploadMeter
                value={slots.selfie.progress}
                label={slots.selfie.message}
                error={slots.selfie.phase === 'error' ? slots.selfie.message : undefined}
              />
            ) : null}
          </div>
          <div className="bx-avatar-stage">
            <div className="bx-avatar-mark">
              <div className="bx-avatar-halo" />
              <div className={`bx-avatar-orb${selfie ? ' is-filled' : ''}`}>
                {selfie ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={selfie} alt="" />
                ) : (
                  <span>سفیر</span>
                )}
              </div>
            </div>
            <div className="bx-avatar-chip">{fullName || 'نام سفیر'}</div>
          </div>
        </section>

        <section className={`bx-slot bx-slot-id${idDone ? ' is-done' : ''}`}>
          <div className="bx-id-shine" />
          <div className="bx-slot-kicker">مدارک شناسایی</div>
          <h2>کارت ملی و شناسنامه</h2>
          <p>سه شات پشت‌سرهم: روی کارت، پشت کارت، صفحه اول شناسنامه. کادر مستطیلی راهنماست.</p>
          <div className="bx-id-row">
            <IdMini label="رو" src={idPack.front} />
            <IdMini label="پشت" src={idPack.back} />
            <IdMini label="شناسنامه" src={idPack.birth} />
          </div>
          <button type="button" className="bx-slot-cta" disabled={slots.id.phase === 'working'} onClick={() => setStudio('id')}>
            {idDone ? 'ثبت دوباره مدارک' : 'شروع اسکن سه‌مرحله‌ای'}
          </button>
          {slots.id.phase !== 'idle' ? (
            <UploadMeter
              value={slots.id.progress}
              label={slots.id.message}
              error={slots.id.phase === 'error' ? slots.id.message : undefined}
            />
          ) : null}
        </section>

        <section className={`bx-slot bx-slot-live${liveness ? ' is-done' : ''}`}>
          <div className="bx-live-play" aria-hidden>▶</div>
          <div>
            <div className="bx-slot-kicker">لایونس · ۱۰ تا ۱۵ ثانیه</div>
            <h2>ویدئوی کوتاه احراز</h2>
            <p className="bx-live-quote">«{livenessScript(fullName)}»</p>
            {liveness ? <video className="bx-live-clip" src={liveness} controls playsInline preload="metadata" /> : null}
            <button type="button" className="bx-slot-cta ghost" disabled={slots.liveness.phase === 'working'} onClick={() => setStudio('liveness')}>
              {liveness ? 'ضبط دوباره' : 'شروع ضبط مربعی'}
            </button>
            {slots.liveness.phase !== 'idle' ? (
              <UploadMeter
                value={slots.liveness.progress}
                label={slots.liveness.message}
                error={slots.liveness.phase === 'error' ? slots.liveness.message : undefined}
              />
            ) : null}
          </div>
        </section>

        {needsVehicle ? (
          <section className={`bx-slot bx-slot-vehicle${vehicle ? ' is-done' : ''}`}>
            <div className="bx-slot-kicker">وسیله فعالیت · {tierLabel(tier)}</div>
            <h2>عکس {tierLabel(tier)}</h2>
            <p>اگر بعداً وسیله را عوض کردید، از پروفایل سفیر باید عکس جدید بفرستید تا بتوانید کار کنید.</p>
            <div className="bx-veh-preview">
              {vehicle ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={vehicle} alt="" />
              ) : (
                <span>کادر ثبت وسیله</span>
              )}
            </div>
            <label className="bx-auth-label" htmlFor="veh-notes">مشخصات وسیله (اختیاری)</label>
            <textarea
              id="veh-notes"
              className="bx-veh-notes"
              rows={2}
              value={vehicleNotes}
              onChange={(e) => setVehicleNotes(e.target.value)}
              onBlur={() => void saveNotes()}
              placeholder="مثلاً رنگ، برند، یا توضیح کوتاه"
            />
            <button type="button" className="bx-slot-cta" disabled={slots.vehicle.phase === 'working'} onClick={() => setStudio('vehicle')}>
              {vehicle ? 'تغییر عکس وسیله' : 'ثبت عکس وسیله'}
            </button>
            {slots.vehicle.phase !== 'idle' ? (
              <UploadMeter
                value={slots.vehicle.progress}
                label={slots.vehicle.message}
                error={slots.vehicle.phase === 'error' ? slots.vehicle.message : undefined}
              />
            ) : null}
          </section>
        ) : (
          <div className="bx-creg-card">برای فعالیت پیاده، عکس وسیله لازم نیست.</div>
        )}

        <div className="bx-creg-card">
          مدارک پس از ارسال در پنل مدیریت بررسی می‌شود. تا تایید، دسترسی کامل سفیر فعال نمی‌شود.
        </div>

        <button type="button" className="bx-auth-cta" onClick={continueNext} disabled={loading || Object.values(slots).some((s) => s.phase === 'working') || !ready}>
          {loading ? 'در حال انتقال…' : ready ? 'ادامه ←' : 'مدارک الزامی را کامل کنید'}
        </button>
      </div>

      <CaptureStudio
        open={studio !== null}
        steps={studioSteps}
        onClose={() => setStudio(null)}
        onComplete={(files) => {
          const slot = studio;
          setStudio(null);
          if (slot) void uploadBlobs(files, slot);
        }}
      />

      <style>{`
        ${courierRegShellCss}
        ${docsCss}
      `}</style>
    </main>
  );
}

function IdMini({ label, src }: { label: string; src?: string }) {
  return (
    <div className={`bx-id-mini${src ? ' is-on' : ''}`}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" />
      ) : (
        <span>{label}</span>
      )}
      {src ? <b>✓</b> : null}
    </div>
  );
}

const docsCss = `
  .bx-slot {
    position: relative;
    overflow: hidden;
    border-radius: 22px;
    padding: 14px;
    margin-bottom: 12px;
    border: 1px solid color-mix(in srgb, var(--accent-600) 16%, var(--cream-200));
    background: var(--cream-50);
  }
  .bx-slot h2 { margin: 2px 0 6px; font-size: 1.02rem; font-weight: 900; color: var(--ink-900); }
  .bx-slot p { margin: 0 0 12px; font-size: .78rem; line-height: 1.6; color: var(--ink-500); }
  .bx-slot-kicker { font-size: .68rem; font-weight: 800; color: var(--accent-600); letter-spacing: .04em; }
  .bx-slot-cta {
    border: none; border-radius: 14px; padding: 11px 14px; cursor: pointer;
    background: var(--accent-600); color: var(--cream-50); font-family: inherit;
    font-weight: 800; font-size: .8rem;
    box-shadow: 0 8px 18px color-mix(in srgb, var(--accent-600) 24%, transparent);
  }
  .bx-slot-cta.ghost {
    background: color-mix(in srgb, var(--accent-600) 10%, var(--cream-50));
    color: var(--accent-600); box-shadow: none;
    border: 1px solid color-mix(in srgb, var(--accent-600) 30%, var(--cream-200));
  }
  .bx-slot-busy {
    background: color-mix(in srgb, var(--accent-600) 10%, var(--cream-50));
    color: var(--accent-600); border-radius: 12px; padding: 10px 12px;
    font-size: .78rem; font-weight: 800; margin-bottom: 12px;
  }
  .bx-slot-avatar {
    display: grid; grid-template-columns: 1.1fr .9fr; gap: 10px; align-items: center;
    background:
      radial-gradient(circle at 100% 0%, color-mix(in srgb, var(--accent-400) 28%, transparent), transparent 46%),
      var(--cream-50);
  }
  .bx-avatar-stage {
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: 8px; min-height: 150px;
  }
  .bx-avatar-mark {
    position: relative; width: 118px; height: 118px;
    display: grid; place-items: center; flex-shrink: 0;
  }
  .bx-avatar-halo {
    position: absolute; inset: 0; border-radius: 50%; pointer-events: none;
    background: color-mix(in srgb, var(--accent-600) 16%, transparent);
    animation: bxHalo 2.8s ease-in-out infinite;
  }
  @keyframes bxHalo {
    0%, 100% { transform: scale(.92); opacity: .55; }
    50% { transform: scale(1.08); opacity: 1; }
  }
  .bx-avatar-orb {
    position: relative; z-index: 1; width: 96px; height: 96px; border-radius: 50%;
    background: var(--cream-200); border: 3px solid var(--cream-50);
    box-shadow: 0 10px 24px color-mix(in srgb, var(--accent-600) 22%, transparent);
    display: grid; place-items: center; overflow: hidden; font-weight: 800; color: var(--ink-500);
  }
  .bx-avatar-orb img { width: 100%; height: 100%; object-fit: cover; }
  .bx-avatar-chip {
    font-size: .68rem; font-weight: 800; color: var(--ink-700);
    background: var(--cream-50); border: 1px solid var(--cream-200);
    border-radius: 999px; padding: 4px 10px; max-width: 100%;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .bx-slot-id {
    background:
      linear-gradient(135deg, color-mix(in srgb, var(--accent-600) 10%, var(--cream-50)), var(--cream-50) 42%);
  }
  .bx-id-shine {
    position: absolute; inset: 0; pointer-events: none;
    background: linear-gradient(110deg, transparent 40%, rgba(255,255,255,.35) 50%, transparent 60%);
    transform: translateX(-60%);
    animation: bxShine 3.6s ease-in-out infinite;
  }
  @keyframes bxShine { 0% { transform: translateX(-70%); } 60%, 100% { transform: translateX(70%); } }
  .bx-id-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 12px; }
  .bx-id-mini {
    aspect-ratio: 1.58; border-radius: 12px; border: 1.5px dashed color-mix(in srgb, var(--accent-600) 35%, var(--cream-300));
    background: color-mix(in srgb, var(--accent-600) 6%, var(--cream-50));
    display: grid; place-items: center; font-size: .68rem; font-weight: 800; color: var(--ink-500);
    overflow: hidden; position: relative;
  }
  .bx-id-mini.is-on { border-style: solid; }
  .bx-id-mini img { width: 100%; height: 100%; object-fit: cover; }
  .bx-id-mini b {
    position: absolute; top: 4px; left: 4px; width: 16px; height: 16px; border-radius: 50%;
    background: var(--accent-600); color: var(--cream-50); font-size: .58rem;
    display: grid; place-items: center;
  }
  .bx-slot-live {
    display: grid; grid-template-columns: 56px 1fr; gap: 12px; align-items: start;
    background: #0d2433; color: #e8f4fc; border-color: transparent;
  }
  .bx-slot-live h2, .bx-slot-live .bx-slot-kicker { color: #d7eefb; }
  .bx-slot-live p, .bx-live-quote { color: rgba(232,244,252,.78) !important; }
  .bx-live-play {
    width: 56px; height: 56px; border-radius: 18px; display: grid; place-items: center;
    background: color-mix(in srgb, var(--accent-400) 28%, #12354d);
    font-size: 1.1rem; animation: bxLivePulse 2s ease-in-out infinite;
  }
  @keyframes bxLivePulse {
    0%, 100% { transform: scale(1); }
    50% { transform: scale(1.06); }
  }
  .bx-live-quote { font-weight: 800; font-size: .78rem !important; line-height: 1.7 !important; }
  .bx-live-clip { width: 100%; max-height: 180px; object-fit: cover; aspect-ratio: 1; border-radius: 12px; margin: 0 0 10px; background: #041018; }
  .bx-slot-vehicle {
    background:
      radial-gradient(ellipse at 0% 100%, color-mix(in srgb, var(--accent-500) 16%, transparent), transparent 50%),
      var(--cream-50);
  }
  .bx-veh-preview {
    height: 132px; border-radius: 16px; overflow: hidden; margin-bottom: 10px;
    background: var(--cream-100); border: 1px solid var(--cream-200);
    display: grid; place-items: center; color: var(--ink-300); font-weight: 800; font-size: .78rem;
  }
  .bx-veh-preview img { width: 100%; height: 100%; object-fit: cover; }
  .bx-veh-notes {
    width: 100%; box-sizing: border-box; border-radius: 12px; border: 1.5px solid var(--cream-300);
    background: var(--cream-50); padding: 10px 12px; font-family: inherit; font-size: .82rem;
    color: var(--ink-900); margin: 6px 0 12px; resize: vertical;
  }
  .bx-veh-notes:focus { outline: none; border-color: var(--accent-600); }
  @media (max-width: 380px) {
    .bx-slot-avatar { grid-template-columns: 1fr; }
  }
`;
