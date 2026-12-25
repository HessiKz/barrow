'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@/lib/motion/navigation';
import { apiFetch, errorMessage } from '@/lib/http/api';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { Field, Textarea } from '@/components/ui/field';
import { CaptureStudio, type CaptureStep } from '@/components/courier/CaptureStudio';
import { UploadMeter } from '@/components/courier/UploadMeter';
import { RegisterScreen, StepNotice, WhyNote, type RegisterStepKey } from '@/components/courier/CourierRegisterShell';
import { KycPlaybackVideo } from '@/components/courier/KycPlaybackVideo';
import { loadCourierKycDraft } from '@/lib/courier/kyc-draft';
import { livenessScript, uploadKycMedia } from '@/lib/courier/kyc-media';
import { persianDigits } from '@/lib/courier/jalali';
import { ageBandOf } from '@/lib/courier/kyc-rules';
import { COURIER_PROFILE_KEY, getCourierProfile, savedDocs, type CourierProfile } from '@/lib/courier/register-api';
import { CheckIcon, CameraIcon, RefreshIcon } from '@/components/icons/v2';
import styles from './documents.module.css';

type DocKey = 'nationalFront' | 'nationalBack' | 'birthCert' | 'selfie' | 'liveness' | 'vehicle';

type DocDef = {
  key: DocKey;
  kind: string;
  title: string;
  reason: string;
  hint: string;
  shape: CaptureStep['shape'];
  facing: CaptureStep['facing'];
};

const DOCS: DocDef[] = [
  {
    key: 'nationalFront',
    kind: 'national_id',
    title: 'روی کارت ملی',
    reason: 'کارت ملی برای تطبیق نام و کد ملی شماست. نام و شماره باید کاملاً خوانا باشد.',
    hint: 'کارت را داخل کادر بگذارید. نور یکنواخت و بدون بازتاب.',
    shape: 'rect',
    facing: 'environment',
  },
  {
    key: 'nationalBack',
    kind: 'national_id_back',
    title: 'پشت کارت ملی',
    reason: 'پشت کارت ملی هم برای بررسی مشخصات لازم است.',
    hint: 'سمت پشت کارت را کامل داخل کادر قرار دهید.',
    shape: 'rect',
    facing: 'environment',
  },
  {
    key: 'birthCert',
    kind: 'birth_cert',
    title: 'صفحهٔ مشخصات شناسنامه',
    reason: 'شناسنامه تاریخ تولد شما را تأیید می‌کند. صفحه‌ای را بگیرید که مشخصات شما روی آن است.',
    hint: 'بدون تا خوردگی و سایه. متن باید خوانا باشد.',
    shape: 'rect',
    facing: 'environment',
  },
  {
    key: 'selfie',
    kind: 'selfie',
    title: 'تصویر کاربری',
    reason: 'یک عکس واضح از صورت شما. همین عکس، نمایهٔ حساب سفیر شما هم می‌شود.',
    hint: 'صورت داخل دایره باشد. بدون عینک دودی و ماسک، رو به دوربین.',
    shape: 'circle',
    facing: 'user',
  },
  {
    key: 'liveness',
    kind: 'liveness',
    title: 'ویدئوی احراز هویت',
    reason: 'یک ویدئوی کوتاه نشان می‌دهد که خودتان هستید. متن نمایش‌داده‌شده را با صدای واضح بخوانید.',
    hint: 'بین ۱۰ تا ۱۵ ثانیه. ابتدا اجازهٔ دوربین و میکروفون را بدهید.',
    shape: 'video',
    facing: 'user',
  },
  {
    key: 'vehicle',
    kind: 'vehicle',
    title: 'عکس وسیله',
    reason: 'عکس وسیله کمک می‌کند سفارش‌های مناسب همان وسیله به شما پیشنهاد شود.',
    hint: 'وسیله را کامل داخل کادر بگیرید.',
    shape: 'rect',
    facing: 'environment',
  },
];

const STEPS: RegisterStepKey[] = ['identity', 'documents', 'terms'];

function requiredDocs(tier?: string | null): DocDef[] {
  return DOCS.filter((d) => d.key !== 'vehicle' || tier !== 'on_foot');
}

export default function CourierDocuments() {
  const router = useRouter();
  const qc = useQueryClient();
  const profileQ = useQuery({ queryKey: COURIER_PROFILE_KEY, queryFn: getCourierProfile });
  const profile = profileQ.data as CourierProfile | null | undefined;
  const [localUrls, setLocalUrls] = useState<Partial<Record<DocKey, string>>>({});
  const [index, setIndex] = useState<number | null>(null);
  const [studio, setStudio] = useState(false);
  const [upload, setUpload] = useState<{ key: DocKey; blob: Blob; pct: number; error?: string } | null>(null);
  const [notes, setNotes] = useState<string | null>(null);
  const [notesSaved, setNotesSaved] = useState(false);
  const [fullName, setFullName] = useState('');
  const [birthOk, setBirthOk] = useState(true);
  const [pageError, setPageError] = useState('');

  const docs = useMemo(() => requiredDocs(profile?.tier), [profile?.tier]);
  const saved = savedDocs(profile);
  const urlOf = (key: DocKey): string | undefined => {
    if (localUrls[key]) return localUrls[key];
    switch (key) {
      case 'nationalFront': return saved.nationalFront;
      case 'nationalBack': return saved.nationalBack;
      case 'birthCert': return saved.birthCert;
      case 'selfie': return saved.selfie;
      case 'liveness': return saved.liveness;
      case 'vehicle': return saved.vehicle;
    }
  };
  const doneCount = docs.filter((d) => Boolean(urlOf(d.key))).length;
  const allDone = doneCount === docs.length;
  const firstTodo = docs.findIndex((d) => !urlOf(d.key));
  const current = index ?? (firstTodo === -1 ? docs.length - 1 : firstTodo);
  const doc = docs[Math.min(current, docs.length - 1)];
  const currentUrl = doc ? urlOf(doc.key) : undefined;
  const isLast = current >= docs.length - 1;

  useEffect(() => {
    const draft = loadCourierKycDraft();
    setFullName(draft?.fullName || profile?.fullName || '');
    const birth = draft?.birthDate;
    if (birth) setBirthOk(ageBandOf(birth).band !== 'blocked');
  }, [profile?.fullName]);

  useEffect(() => {
    if (!profileQ.isSuccess) return;
    if (!profile?.nationalIdNumber && !profile?.foreignNationalCode) {
      router.replace('/courier/register/kyc');
      return;
    }
    if (profile.kycStatus === 'approved') router.replace('/courier');
  }, [profileQ.isSuccess, profile, router]);

  useEffect(() => {
    if (notes === null && profile) setNotes(saved.vehicleNotes);
  }, [profile, notes, saved.vehicleNotes]);

  const step: CaptureStep | null = doc
    ? {
        id: doc.kind,
        title: doc.title,
        reason: doc.reason,
        hint: doc.hint,
        shape: doc.shape,
        facing: doc.facing,
        script: doc.key === 'liveness' ? livenessScript(fullName) : undefined,
      }
    : null;

  const runUpload = async (key: DocKey, blob: Blob) => {
    const def = DOCS.find((d) => d.key === key);
    if (!def) return;
    setPageError('');
    setUpload({ key, blob, pct: 0 });
    try {
      const { url } = await uploadKycMedia({
        kind: def.kind,
        blob,
        filename: def.kind,
        notes: key === 'vehicle' ? notes ?? undefined : undefined,
        onProgress: (pct) => setUpload((u) => (u ? { ...u, pct } : u)),
      });
      setLocalUrls((m) => ({ ...m, [key]: url }));
      setUpload(null);
      toast.success(`${def.title} ارسال شد`);
      await qc.invalidateQueries({ queryKey: COURIER_PROFILE_KEY });
    } catch (e) {
      setUpload((u) => (u ? { ...u, pct: 0, error: errorMessage(e) } : u));
    }
  };

  const saveNotes = async () => {
    if (notes === null) return;
    try {
      await apiFetch('/api/courier/kyc/upload', { json: { kind: 'vehicle', notes: notes.trim(), dataBase64: '' } });
      setNotesSaved(true);
      await qc.invalidateQueries({ queryKey: COURIER_PROFILE_KEY });
    } catch (e) {
      setPageError(errorMessage(e));
    }
  };

  const go = (to: number) => {
    setUpload(null);
    setIndex(Math.max(0, Math.min(docs.length - 1, to)));
  };

  const primary = () => {
    if (!doc) return;
    if (upload && upload.error) {
      void runUpload(upload.key, upload.blob);
      return;
    }
    if (!currentUrl) return setStudio(true);
    if (isLast) {
      if (allDone) router.push('/courier/register/terms');
      return;
    }
    go(current + 1);
  };

  if (profileQ.isPending || !profile || !doc) {
    return (
      <RegisterScreen title="مدارک" steps={STEPS} current="documents" backHref="/courier/register/kyc">
        <div className={styles.skeleton} aria-hidden="true" />
      </RegisterScreen>
    );
  }

  const primaryLabel = upload && upload.error
    ? 'تلاش دوباره ارسال'
    : !currentUrl
      ? `گرفتن ${doc.title}`
      : isLast
        ? allDone
          ? 'ادامه به قوانین'
          : 'مدارک ناقص مانده'
        : 'مدرک بعدی';

  const primaryDisabled = Boolean(upload && !upload.error) || (isLast && currentUrl !== undefined && !allDone);

  return (
    <RegisterScreen
      title={doc.title}
      lead={`مدرک ${persianDigits(current + 1)} از ${persianDigits(docs.length)} · ${persianDigits(doneCount)} مورد ارسال شده`}
      steps={STEPS}
      current="documents"
      backHref="/courier/register/kyc"
      footer={
        <div className={styles.footerRow}>
          {current > 0 ? (
            <Button variant="outline" size="lg" onClick={() => go(current - 1)} icon={<RefreshIcon size={18} />} aria-label="مدرک قبلی">
              قبلی
            </Button>
          ) : null}
          <Button size="lg" block={current === 0} loading={Boolean(upload && !upload.error)} disabled={primaryDisabled} onClick={primary}>
            {primaryLabel}
          </Button>
        </div>
      }
    >
      <nav className={styles.dots} aria-label="مدارک">
        {docs.map((d, i) => {
          const done = Boolean(urlOf(d.key));
          return (
            <button
              key={d.key}
              type="button"
              className={`${styles.dot} ${i === current ? styles.dotOn : ''} ${done ? styles.dotDone : ''}`}
              onClick={() => go(i)}
              aria-label={`${d.title}${done ? '، ارسال شده' : '، هنوز ارسال نشده'}`}
              aria-current={i === current ? 'step' : undefined}
            >
              {done ? <CheckIcon size={14} /> : persianDigits(i + 1)}
            </button>
          );
        })}
      </nav>

      {!birthOk ? <StepNotice>ثبت‌نام برای افراد زیر ۱۵ سال امکان‌پذیر نیست.</StepNotice> : null}
      {pageError ? <StepNotice>{pageError}</StepNotice> : null}

      <WhyNote>{doc.reason}</WhyNote>

      <div className={styles.preview}>
        {upload && upload.key === doc.key ? (
          <div className={styles.uploading}>
            <UploadMeter
              value={upload.pct}
              label={upload.error ? 'ارسال ناموفق بود' : 'در حال ارسال…'}
              error={upload.error}
              onRetry={() => void runUpload(upload.key, upload.blob)}
            />
          </div>
        ) : currentUrl ? (
          doc.shape === 'video' ? (
            <KycPlaybackVideo key={currentUrl} className={styles.media} src={currentUrl} />
          ) : (
            // Served no-store by the API; no caching on our side.
            // eslint-disable-next-line @next/next/no-img-element
            <img className={styles.media} src={currentUrl} alt={`${doc.title} ارسال شده`} />
          )
        ) : (
          <div className={styles.empty}>
            <CameraIcon size={32} />
            <span>هنوز ارسال نشده</span>
          </div>
        )}
      </div>

      {currentUrl && !upload ? (
        <div className={styles.rowBtns}>
          <span className={styles.sent}>
            <CheckIcon size={16} /> ارسال شد
          </span>
          <button type="button" className={styles.linkBtn} onClick={() => setStudio(true)}>
            گرفتن دوباره
          </button>
        </div>
      ) : null}

      {doc.key === 'vehicle' ? (
        <div className={styles.notes}>
          <Field label="مشخصات وسیله" optional hint="مثلاً رنگ، برند یا اندازهٔ سبد. بعداً هم می‌توانید تغییر دهید.">
            <Textarea
              rows={3}
              value={notes ?? ''}
              maxLength={500}
              onChange={(e) => {
                setNotes(e.target.value);
                setNotesSaved(false);
              }}
              onBlur={() => void saveNotes()}
            />
          </Field>
          {notesSaved ? <span className={styles.sent}>مشخصات ذخیره شد</span> : null}
        </div>
      ) : null}

      <CaptureStudio
        open={studio}
        steps={step ? [step] : []}
        onClose={() => setStudio(false)}
        onComplete={(files) => {
          setStudio(false);
          const blob = files[doc.kind];
          if (blob) void runUpload(doc.key, blob);
        }}
      />
    </RegisterScreen>
  );
}
