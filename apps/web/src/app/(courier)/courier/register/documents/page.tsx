'use client';

import { useRouter } from '@/lib/motion/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  CourierRegisterStepper,
  courierRegShellCss,
} from '@/components/courier/CourierRegisterShell';
import { loadCourierKycDraft, saveCourierKycDraft } from '@/lib/courier/kyc-draft';

type DocKind = 'national_id' | 'selfie' | 'liveness';

type UploadedDoc = {
  url: string;
  name: string;
  sizeLabel: string;
  preview?: string;
};

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} بایت`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} کیلوبایت`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} مگابایت`;
}

async function fileToBase64(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  let binary = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary);
}

export default function CourierDocuments() {
  const router = useRouter();
  const [national, setNational] = useState<UploadedDoc | null>(null);
  const [selfie, setSelfie] = useState<UploadedDoc | null>(null);
  const [liveness, setLiveness] = useState<UploadedDoc | null>(null);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState<DocKind | null>(null);
  const [loading, setLoading] = useState(false);

  const nationalRef = useRef<HTMLInputElement>(null);
  const selfieRef = useRef<HTMLInputElement>(null);
  const livenessRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const draft = loadCourierKycDraft();
    if (!draft?.fullName) {
      router.replace('/courier/register/kyc');
      return;
    }
    if (draft.nationalIdPhotoUrl) {
      setNational({
        url: draft.nationalIdPhotoUrl,
        name: draft.nationalIdFileName || 'national_id.jpg',
        sizeLabel: 'آپلود شده',
        preview: draft.nationalIdPhotoUrl.startsWith('/') ? draft.nationalIdPhotoUrl : undefined,
      });
    }
    if (draft.selfiePhotoUrl) {
      setSelfie({
        url: draft.selfiePhotoUrl,
        name: draft.selfieFileName || 'selfie.jpg',
        sizeLabel: 'آپلود شده',
        preview: draft.selfiePhotoUrl.startsWith('/') ? draft.selfiePhotoUrl : undefined,
      });
    }
    if (draft.livenessVideoUrl) {
      setLiveness({
        url: draft.livenessVideoUrl,
        name: draft.livenessFileName || 'liveness.mp4',
        sizeLabel: 'آپلود شده',
      });
    }
  }, [router]);

  const upload = async (kind: DocKind, file: File) => {
    if (file.size > 10 * 1024 * 1024) {
      setError('حجم فایل نباید بیشتر از ۱۰ مگابایت باشد');
      return;
    }
    setError('');
    setUploading(kind);
    try {
      const dataBase64 = await fileToBase64(file);
      const res = await fetch('/api/courier/kyc/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind,
          filename: file.name,
          contentType: file.type || 'application/octet-stream',
          dataBase64,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'آپلود ناموفق بود');
        return;
      }
      const preview = file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined;
      const doc: UploadedDoc = {
        url: data.url,
        name: file.name,
        sizeLabel: formatSize(file.size),
        preview,
      };
      if (kind === 'national_id') {
        setNational(doc);
        saveCourierKycDraft({ nationalIdPhotoUrl: data.url, nationalIdFileName: file.name });
      } else if (kind === 'selfie') {
        setSelfie(doc);
        saveCourierKycDraft({ selfiePhotoUrl: data.url, selfieFileName: file.name });
      } else {
        setLiveness(doc);
        saveCourierKycDraft({ livenessVideoUrl: data.url, livenessFileName: file.name });
      }
    } catch {
      setError('ارتباط با سرور برقرار نشد');
    } finally {
      setUploading(null);
    }
  };

  const onPick = (kind: DocKind, files: FileList | null) => {
    const file = files?.[0];
    if (file) void upload(kind, file);
  };

  const continueNext = () => {
    // مدارک در این مرحله موقتاً اختیاری‌اند تا کل جریان ثبت‌نام قابل تست باشد.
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

      <div className="bx-creg-body">
        <span className="bx-creg-kicker">گام ۲ از ۳ · مدارک هویتی</span>
        <CourierRegisterStepper current={2} />

        <h1 className="bx-creg-title">مدارک احراز هویت</h1>
        <p className="bx-creg-lead">
          در نسخهٔ فعلی آزمایشی، بارگذاری مدارک اختیاری است تا بتوانید همهٔ مراحل ثبت‌نام را ببینید. در فعال‌سازی نهایی، تصویر مدرک و سلفی لازم خواهد بود.
        </p>

        {error ? <div className="bx-auth-error">{error}</div> : null}

        <DocSlot
          title="تصویر کارت ملی / مدرک اتباع"
          hint="نور کافی · بدون بازتاب · چهارگوش کامل مدرک"
          accept="image/*"
          capture={undefined}
          doc={national}
          busy={uploading === 'national_id'}
          inputRef={nationalRef}
          onPick={(f) => onPick('national_id', f)}
          onRemove={() => {
            setNational(null);
            saveCourierKycDraft({ nationalIdPhotoUrl: '', nationalIdFileName: '' });
          }}
          onBrowse={() => nationalRef.current?.click()}
          optional
        />

        <DocSlot
          title="تصویر سلفی"
          hint="دوربین را روبه‌روی صورت بگیرید · عینک دودی نباشد"
          accept="image/*"
          capture="user"
          doc={selfie}
          busy={uploading === 'selfie'}
          inputRef={selfieRef}
          onPick={(f) => onPick('selfie', f)}
          onRemove={() => {
            setSelfie(null);
            saveCourierKycDraft({ selfiePhotoUrl: '', selfieFileName: '' });
          }}
          onBrowse={() => selfieRef.current?.click()}
          emptyIcon="camera"
          optional
        />

        <DocSlot
          title="ویدئوی کوتاه احراز (اختیاری)"
          hint="۵ تا ۱۵ ثانیه · صورت در کادر · آهسته سر را بچرخانید"
          accept="video/*"
          capture="user"
          doc={liveness}
          busy={uploading === 'liveness'}
          inputRef={livenessRef}
          onPick={(f) => onPick('liveness', f)}
          onRemove={() => {
            setLiveness(null);
            saveCourierKycDraft({ livenessVideoUrl: '', livenessFileName: '' });
          }}
          onBrowse={() => livenessRef.current?.click()}
          emptyIcon="video"
          optional
        />

        <div className="bx-creg-card">
          مدارک شما توسط مدیریت بررسی و حداکثر ظرف ۴۸ ساعت تأیید می‌شود. تا پیش از تأیید، دسترسی به داشبورد سفیران قفل است.
        </div>

        <button type="button" className="bx-auth-cta" onClick={continueNext} disabled={loading || !!uploading}>
          {loading ? 'در حال انتقال…' : 'ادامه ←'}
        </button>
      </div>

      <style>{`
        ${courierRegShellCss}
        .bx-doc {
          border: 2px dashed var(--accent-600);
          background: rgba(200,134,46,0.04);
          border-radius: 14px;
          padding: 14px;
          margin-bottom: 14px;
          transition: border-color 0.2s ease, background 0.2s ease, transform 0.2s ease;
        }
        .bx-doc:hover { background: rgba(200,134,46,0.07); }
        .bx-doc.is-filled { border-style: solid; }
        .bx-doc-title { font-size: 0.78rem; font-weight: 800; color: var(--ink-900); margin-bottom: 4px; }
        .bx-doc-hint { font-size: 0.7rem; color: var(--ink-500); margin-bottom: 10px; line-height: 1.45; }
        .bx-doc-empty {
          display: flex; flex-direction: column; align-items: center; gap: 6px;
          padding: 18px 8px; color: var(--ink-700); font-size: 0.82rem; font-weight: 700; cursor: pointer;
        }
        .bx-doc-empty small { font-weight: 600; color: var(--ink-500); font-size: 0.7rem; }
        .bx-doc-filled {
          display: flex; align-items: center; gap: 12px; text-align: right;
        }
        .bx-doc-thumb {
          width: 64px; height: 48px; border-radius: 8px; background: var(--cream-300);
          border: 1px solid var(--cream-400); overflow: hidden; flex-shrink: 0;
          display: flex; align-items: center; justify-content: center; position: relative;
        }
        .bx-doc-thumb img { width: 100%; height: 100%; object-fit: cover; }
        .bx-doc-check {
          position: absolute; top: -6px; right: -6px; width: 18px; height: 18px; border-radius: 50%;
          background: var(--accent-600); color: var(--cream-50); font-size: 0.62rem; font-weight: 800;
          display: flex; align-items: center; justify-content: center; border: 1.5px solid var(--cream-50);
        }
        .bx-doc-meta { flex: 1; min-width: 0; }
        .bx-doc-name { font-weight: 800; font-size: 0.8rem; direction: ltr; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .bx-doc-size { font-size: 0.7rem; color: var(--ink-500); margin-top: 2px; }
        .bx-doc-actions { display: flex; gap: 8px; }
        .bx-doc-btn {
          border: none; background: none; color: var(--accent-600); font-family: inherit;
          font-size: 0.72rem; font-weight: 700; cursor: pointer; padding: 4px;
        }
        .bx-doc-btn.danger { color: var(--danger); }
        .bx-doc-busy { opacity: 0.65; pointer-events: none; }
      `}</style>
    </main>
  );
}

function DocSlot({
  title,
  hint,
  accept,
  capture,
  doc,
  busy,
  inputRef,
  onPick,
  onRemove,
  onBrowse,
  emptyIcon = 'id',
  optional,
}: {
  title: string;
  hint: string;
  accept: string;
  capture?: 'user' | 'environment';
  doc: UploadedDoc | null;
  busy: boolean;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onPick: (files: FileList | null) => void;
  onRemove: () => void;
  onBrowse: () => void;
  emptyIcon?: 'id' | 'camera' | 'video';
  optional?: boolean;
}) {
  return (
    <div className={`bx-doc${doc ? ' is-filled' : ''}${busy ? ' bx-doc-busy' : ''}`}>
      <div className="bx-doc-title">
        {title}
        {optional ? <span style={{ color: 'var(--ink-500)', fontWeight: 600 }}> · اختیاری</span> : null}
      </div>
      <div className="bx-doc-hint">{hint}</div>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        capture={capture}
        hidden
        onChange={(e) => onPick(e.target.files)}
      />
      {doc ? (
        <div className="bx-doc-filled">
          <div className="bx-doc-thumb">
            {doc.preview ? <img src={doc.preview} alt="" /> : <DocIcon kind={emptyIcon} />}
            <span className="bx-doc-check">✓</span>
          </div>
          <div className="bx-doc-meta">
            <div className="bx-doc-name">{doc.name}</div>
            <div className="bx-doc-size">آپلود شد · {doc.sizeLabel}</div>
          </div>
          <div className="bx-doc-actions">
            <button type="button" className="bx-doc-btn" onClick={onBrowse}>
              تغییر
            </button>
            <button type="button" className="bx-doc-btn danger" onClick={onRemove}>
              حذف
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="bx-doc-empty" onClick={onBrowse}>
          <DocIcon kind={emptyIcon} />
          <div>{busy ? 'در حال آپلود…' : emptyIcon === 'camera' ? 'دوربین یا گالری' : emptyIcon === 'video' ? 'ضبط یا انتخاب ویدئو' : 'انتخاب از گالری / فایل'}</div>
          <small>حداکثر ۱۰ مگابایت</small>
        </button>
      )}
    </div>
  );
}

function DocIcon({ kind }: { kind: 'id' | 'camera' | 'video' }) {
  if (kind === 'camera') {
    return (
      <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#C8862E" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 7a2 2 0 0 1 2-2h3l2-2h6l2 2h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7z" />
        <circle cx="12" cy="13" r="4" />
      </svg>
    );
  }
  if (kind === 'video') {
    return (
      <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#C8862E" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="6" width="14" height="12" rx="2" />
        <path d="M17 10l4-2v8l-4-2z" />
      </svg>
    );
  }
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#4A3F2E" strokeWidth="1.8">
      <rect x="2" y="6" width="20" height="14" rx="2" />
      <circle cx="8" cy="11" r="2" />
      <line x1="12" y1="11" x2="18" y2="11" strokeLinecap="round" />
      <line x1="12" y1="14" x2="18" y2="14" strokeLinecap="round" />
    </svg>
  );
}
