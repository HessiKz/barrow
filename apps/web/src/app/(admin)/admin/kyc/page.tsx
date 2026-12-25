'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toPersianDigits, formatJalaliPretty } from '@barrow/types';
import { KycPlaybackVideo } from '@/components/admin/legacy/KycPlaybackVideo';

interface GuardianInfo {
  guardianFullName: string;
  guardianNationalId?: string | null;
  guardianMobile: string;
  otpVerified: boolean;
  letterUrl?: string | null;
}

interface QueueItem {
  userId: string;
  fullName: string | null;
  phone: string;
  tier: string;
  nationalIdNumber: string | null;
  foreignNationalCode: string | null;
  kycStatus: string;
  nationalIdPhotoUrl: string;
  nationalIdBackUrl?: string | null;
  birthCertPhotoUrl?: string | null;
  selfiePhotoUrl: string;
  livenessVideoUrl: string | null;
  vehiclePhotoUrl?: string | null;
  vehicleNotes?: string | null;
  registrationComplete: boolean;
  birthDate?: string | null;
  isMinor?: boolean;
  guardian?: GuardianInfo | null;
  updatedAt: string;
}

const STATUS_TABS = [
  { key: 'pending', label: 'در انتظار بررسی' },
  { key: 'approved', label: 'تایید شده' },
  { key: 'rejected', label: 'رد شده' },
  { key: 'needs_in_person_review', label: 'بررسی حضوری' },
] as const;

const TIERS: Record<string, string> = {
  four_wheel: 'چهارچرخ',
  hand_cart: 'چرخ‌دستی',
  two_wheel: 'دوچرخه',
  on_foot: 'پیاده',
};

export default function KycPage() {
  const [status, setStatus] = useState<string>('pending');
  const [items, setItems] = useState<QueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<QueueItem | null>(null);
  const [zoom, setZoom] = useState<{ src: string; label: string } | null>(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const loadSeq = useRef(0);

  useEffect(() => { setMounted(true); }, []);

  const load = useCallback(async (s: string) => {
    const seq = ++loadSeq.current;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/kyc?status=${encodeURIComponent(s)}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? 'خطا در دریافت اطلاعات');
      }
      if (seq !== loadSeq.current) return;
      setItems(Array.isArray(data.items) ? data.items : []);
      if (typeof data.pendingCount === 'number') {
        window.dispatchEvent(new CustomEvent('kyc-pending-count', { detail: data.pendingCount }));
      }
    } catch {
      if (seq !== loadSeq.current) return;
      setError('خطا در دریافت اطلاعات');
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, []);

  useEffect(() => { void load(status); }, [status, load]);

  useEffect(() => {
    if (!selected) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !zoom && !rejectOpen) setSelected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [selected, zoom, rejectOpen]);

  const decide = async (
    item: QueueItem,
    decision: 'approved' | 'rejected' | 'needs_in_person_review',
    why?: string
  ) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/kyc/${item.userId}/decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, reason: why ?? undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setToast({ ok: false, text: data.error ?? 'خطا در ثبت تصمیم' });
      } else {
        setToast({
          ok: true,
          text: decision === 'approved' ? 'تایید شد ✓' : decision === 'rejected' ? 'رد شد' : 'به بررسی حضوری ارجاع شد',
        });
        setSelected(null);
        setRejectOpen(false);
        setReason('');
        void load(status);
      }
    } catch {
      setToast({ ok: false, text: 'خطا در ثبت تصمیم' });
    } finally {
      setBusy(false);
      setTimeout(() => setToast(null), 2600);
    }
  };

  return (
    <div dir="rtl">
      <div style={{ marginBottom: 20 }}>
        <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--ink-900)' }}>درخواست‌های احراز هویت</div>
        <div style={{ fontSize: '.82rem', color: 'var(--ink-500)', marginTop: 4 }}>بررسی مدارک پیک‌ها و تایید یا رد درخواست</div>
      </div>

      <div role="tablist" style={{ display: 'flex', gap: 8, marginBottom: 18, flexWrap: 'wrap' }}>
        {STATUS_TABS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={status === t.key}
            className={`kyc-tab${status === t.key ? ' is-active' : ''}`}
            onClick={() => { setStatus(t.key); setSelected(null); }}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="kyc-layout">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {loading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="kyc-skel" style={{ animationDelay: `${i * 90}ms` }} />
            ))
          ) : error ? (
            <div className="kyc-empty">
              <div style={{ marginBottom: 12 }}>{error}</div>
              <button type="button" className="kyc-btn ghost" onClick={() => void load(status)}>دوباره‌تلاش</button>
            </div>
          ) : items.length === 0 ? (
            <div className="kyc-empty">موردی در این وضعیت نیست</div>
          ) : (
            items.map((it, i) => (
              <button key={it.userId} type="button"
                className={`kyc-row${selected?.userId === it.userId ? ' is-active' : ''}`}
                style={{ animationDelay: `${Math.min(i, 8) * 60}ms` }}
                onClick={() => setSelected(it)}>
                <span className="kyc-avatar">{(it.fullName ?? '؟').trim().charAt(0)}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <b style={{ fontSize: '.88rem', color: 'var(--ink-900)' }}>{it.fullName ?? 'بدون نام'}</b>
                    {it.isMinor ? <span className="kyc-chip minor">زیر ۱۸ سال</span> : null}
                    <span className={`kyc-chip${it.registrationComplete ? ' ok' : ''}`}>
                      {it.registrationComplete ? 'مدارک کامل' : 'ناقص'}
                    </span>
                  </span>
                  <span style={{ display: 'block', fontSize: '.74rem', color: 'var(--ink-500)', marginTop: 3 }}>
                    {TIERS[it.tier] ?? it.tier} · {it.phone}
                  </span>
                </span>
                <span style={{ color: 'var(--ink-300)', fontSize: '1.1rem' }}>‹</span>
              </button>
            ))
          )}
        </div>

        {selected && mounted ? createPortal(
          <div
            className="admin-root kyc-overlay kyc-detail-ov"
            role="presentation"
            onClick={() => { if (!zoom && !rejectOpen) setSelected(null); }}
          >
          <aside
            key={selected.userId}
            className="kyc-detail"
            role="dialog"
            aria-modal="true"
            aria-labelledby="kyc-detail-title"
            onClick={(e) => e.stopPropagation()}
          >
            <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', marginBottom: 14 }}>
              <div>
                <div id="kyc-detail-title" style={{ fontWeight: 800, fontSize: '1.05rem', color: 'var(--ink-900)', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  {selected.fullName ?? 'بدون نام'}
                  {selected.isMinor ? <span className="kyc-chip minor">زیر ۱۸ سال</span> : null}
                </div>
                <div style={{ fontSize: '.76rem', color: 'var(--ink-500)', marginTop: 3 }}>
                  {TIERS[selected.tier] ?? selected.tier} · {selected.phone}
                  {selected.birthDate ? ` · متولد ${toPersianDigits(formatJalaliPretty(selected.birthDate) || selected.birthDate)}` : ''}
                </div>
              </div>
              <button type="button" aria-label="بستن" style={{
                border: 'none', background: 'var(--cream-100)', width: 30, height: 30,
                borderRadius: 8, cursor: 'pointer', color: 'var(--ink-500)', transition: 'background .15s ease',
              }} onClick={() => setSelected(null)}>×</button>
            </header>

            <dl style={{ display: 'flex', gap: 22, margin: '0 0 14px' }}>
              <div><dt style={{ fontSize: '.68rem', color: 'var(--ink-500)' }}>کد ملی</dt>
                <dd style={{ margin: '3px 0 0', fontWeight: 800, fontSize: '.85rem', color: 'var(--ink-900)' }}>
                  {selected.nationalIdNumber ?? selected.foreignNationalCode ?? '—'}
                </dd></div>
              <div><dt style={{ fontSize: '.68rem', color: 'var(--ink-500)' }}>وضعیت</dt>
                <dd style={{ margin: '3px 0 0', fontWeight: 800, fontSize: '.85rem', color: 'var(--ink-900)' }}>
                  {STATUS_TABS.find((t) => t.key === selected.kycStatus)?.label ?? selected.kycStatus}
                </dd></div>
            </dl>

            {selected.isMinor ? (
              <div style={{
                background: 'var(--cream-100)', border: '1px solid var(--cream-200)',
                borderInlineStart: '3px solid var(--accent-500)', borderRadius: 10,
                padding: '12px 14px', marginBottom: 16, fontSize: '.8rem', lineHeight: 1.7,
              }}>
                <div style={{ fontWeight: 800, color: 'var(--ink-900)', marginBottom: 6 }}>سرپرست (زیر ۱۸ سال)</div>
                {selected.guardian ? (
                  <>
                    <div><b>نام:</b> {selected.guardian.guardianFullName}</div>
                    <div><b>موبایل:</b> <span style={{ direction: 'ltr', unicodeBidi: 'embed' }}>{toPersianDigits(selected.guardian.guardianMobile)}</span></div>
                    {selected.guardian.guardianNationalId ? (
                      <div><b>کد ملی سرپرست:</b> {toPersianDigits(selected.guardian.guardianNationalId)}</div>
                    ) : null}
                    <div>
                      <b>تایید OTP:</b>{' '}
                      <span style={{ color: selected.guardian.otpVerified ? 'var(--success)' : 'var(--danger)', fontWeight: 800 }}>
                        {selected.guardian.otpVerified ? 'تایید شده' : 'تایید نشده'}
                      </span>
                    </div>
                    {selected.guardian.letterUrl ? (
                      <div style={{ marginTop: 6 }}>
                        <a href={selected.guardian.letterUrl} target="_blank" rel="noreferrer"
                          style={{ color: 'var(--accent-600)', fontWeight: 700, textDecoration: 'none' }}>
                          مشاهده رضایت‌نامه ↗
                        </a>
                      </div>
                    ) : (
                      <div style={{ color: 'var(--ink-500)' }}>رضایت‌نامه امضاشده بارگذاری نشده</div>
                    )}
                  </>
                ) : (
                  <div style={{ color: 'var(--danger)', fontWeight: 700 }}>
                    ⚠ رکورد رضایت سرپرست یافت نشد — برای متقاضی زیر ۱۸ سال
                  </div>
                )}
              </div>
            ) : null}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10, marginBottom: 16 }}>
              <DocCard label="روی کارت ملی" src={selected.nationalIdPhotoUrl} onZoom={() => setZoom({ src: selected.nationalIdPhotoUrl, label: 'روی کارت ملی' })} />
              <DocCard label="پشت کارت ملی" src={selected.nationalIdBackUrl} onZoom={() => selected.nationalIdBackUrl && setZoom({ src: selected.nationalIdBackUrl, label: 'پشت کارت ملی' })} />
              <DocCard label="صفحه اول شناسنامه" src={selected.birthCertPhotoUrl} onZoom={() => selected.birthCertPhotoUrl && setZoom({ src: selected.birthCertPhotoUrl, label: 'شناسنامه' })} />
              <DocCard label="تصویر کاربری" src={selected.selfiePhotoUrl} round onZoom={() => setZoom({ src: selected.selfiePhotoUrl, label: 'تصویر کاربری' })} />
              {selected.livenessVideoUrl && selected.livenessVideoUrl !== 'draft' ? (
                <div className="kyc-doc">
                  <div className="kyc-doc-label">ویدئوی احراز</div>
                  <KycPlaybackVideo className="kyc-doc-media" src={selected.livenessVideoUrl} />
                </div>
              ) : null}
              <DocCard label="وسیله نقلیه" src={selected.vehiclePhotoUrl} onZoom={() => selected.vehiclePhotoUrl && setZoom({ src: selected.vehiclePhotoUrl, label: 'وسیله نقلیه' })} />
            </div>
            {selected.vehicleNotes ? (
              <div style={{ fontSize: '.8rem', color: 'var(--ink-700)', marginBottom: 14, background: 'var(--cream-100)', borderRadius: 10, padding: '10px 12px' }}>
                <b>مشخصات وسیله:</b> {selected.vehicleNotes}
              </div>
            ) : null}

            {selected.kycStatus === 'pending' || selected.kycStatus === 'needs_in_person_review' ? (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', borderTop: '1px solid var(--cream-200)', paddingTop: 14 }}>
                <button type="button" disabled={busy} className="kyc-btn primary"
                  onClick={() => decide(selected, 'approved')}>تایید احراز هویت</button>
                <button type="button" disabled={busy} className="kyc-btn danger"
                  onClick={() => setRejectOpen(true)}>رد درخواست</button>
                <button type="button" disabled={busy} className="kyc-btn ghost"
                  onClick={() => decide(selected, 'needs_in_person_review')}>ارجاع به بررسی حضوری</button>
              </div>
            ) : null}
          </aside>
          </div>,
          document.body,
        ) : null}
      </div>

      {rejectOpen && selected ? (
        <div className="kyc-overlay" onClick={() => setRejectOpen(false)}>
          <div className="kyc-dialog" onClick={(e) => e.stopPropagation()}>
            <h3>علت رد کردن را بنویسید</h3>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={4} autoFocus
              placeholder="مثلاً: عکس کارت ملی ناخوانا است؛ با کیفیت بالاتر بارگذاری کنید." />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
              <button type="button" className="kyc-btn ghost" onClick={() => setRejectOpen(false)}>انصراف</button>
              <button type="button" disabled={busy || reason.trim().length < 3} className="kyc-btn danger"
                onClick={() => decide(selected, 'rejected', reason.trim())}>ثبت رد شدن</button>
            </div>
          </div>
        </div>
      ) : null}

      {zoom ? (
        <div className="kyc-overlay" onClick={() => setZoom(null)}>
          <figure onClick={(e) => e.stopPropagation()} style={{ margin: 0, maxWidth: 'min(720px, 92vw)' }}>
            <figcaption style={{ color: 'var(--cream-100)', fontSize: '.78rem', marginBottom: 8, textAlign: 'right' }}>{zoom.label}</figcaption>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={zoom.src} alt={zoom.label} style={{ maxWidth: '100%', maxHeight: '78vh', borderRadius: 12, display: 'block' }} />
          </figure>
        </div>
      ) : null}

      {toast ? <div className={`kyc-toast${toast.ok ? ' ok' : ' bad'}`}>{toast.text}</div> : null}

      <style>{`
        .kyc-tab { padding: 8px 16px; border-radius: 999px; border: 1px solid var(--cream-300);
          background: var(--cream-50); color: var(--ink-700); font-family: Vazirmatn, sans-serif;
          font-size: .8rem; font-weight: 700; cursor: pointer; transition: all .22s cubic-bezier(.2,.7,.3,1); }
        .kyc-tab:hover { transform: translateY(-1px); border-color: var(--accent-600); }
        .kyc-tab.is-active { background: var(--accent-600); border-color: var(--accent-600); color: var(--cream-50); }
        .kyc-layout { display: flex; flex-direction: column; max-width: 560px; }
        @keyframes kycRowIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
        .kyc-row { display: flex; align-items: center; gap: 12px; width: 100%; padding: 14px; text-align: right;
          background: var(--cream-50); border: 1px solid var(--cream-200); border-radius: 12px; cursor: pointer;
          font-family: inherit; animation: kycRowIn .34s both cubic-bezier(.2,.7,.3,1);
          transition: transform .18s ease, box-shadow .18s ease, border-color .18s ease; }
        .kyc-row:hover { transform: translateY(-2px); box-shadow: 0 8px 24px color-mix(in srgb, var(--ink-900) 8%, transparent); }
        .kyc-row.is-active { border-color: var(--accent-600); box-shadow: 0 8px 24px rgba(22,119,187,.14); }
        .kyc-avatar { width: 42px; height: 42px; border-radius: 50%; background: var(--cream-200);
          display: grid; place-items: center; font-weight: 800; color: var(--ink-700); flex-shrink: 0; }
        .kyc-chip { font-size: .62rem; font-weight: 700; padding: 2px 8px; border-radius: 999px;
          background: rgba(160,69,69,.12); color: var(--danger); }
        .kyc-chip.ok { background: rgba(74,124,89,.13); color: var(--success); }
        .kyc-chip.minor { background: color-mix(in srgb, var(--accent-600) 12%, transparent);
          color: var(--accent-600); border: 1px solid color-mix(in srgb, var(--accent-600) 35%, transparent); }
        @keyframes kycSkelBg { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
        .kyc-skel { height: 70px; border-radius: 12px; animation: kycSkelBg 1.3s linear infinite, kycRowIn .3s both;
          background: linear-gradient(270deg, var(--cream-100) 25%, var(--cream-200) 50%, var(--cream-100) 75%);
          background-size: 200% 100%; }
        .kyc-empty { padding: 40px; text-align: center; color: var(--ink-500); background: var(--cream-50);
          border: 1px dashed var(--cream-300); border-radius: 12px; }
        @keyframes kycDetailIn { from { opacity: 0; transform: translateX(-14px); } to { opacity: 1; transform: none; } }
        /* Two classes: it must stay under the reject and zoom overlays, which share .kyc-overlay. */
        .kyc-overlay.kyc-detail-ov { z-index: 280; align-items: center; }
        .kyc-detail { width: min(760px, 96vw); max-height: min(88vh, 920px); overflow: auto; overscroll-behavior: contain;
          background: var(--cream-50); border: 1px solid var(--cream-200);
          border-radius: 18px; padding: 22px; box-shadow: 0 28px 64px rgba(12, 32, 48, .28);
          animation: kycPopIn .28s both cubic-bezier(.2,.7,.3,1); }
        .kyc-doc { background: var(--cream-100); border: 1px solid var(--cream-200); border-radius: 10px; overflow: hidden; }
        .kyc-doc-label { font-size: .68rem; font-weight: 700; color: var(--ink-500); padding: 8px 10px 0; }
        .kyc-doc-media { width: 100%; aspect-ratio: 4/3; object-fit: cover; display: block;
          cursor: zoom-in; transition: transform .25s ease; background: var(--cream-200); }
        .kyc-doc-media:hover { transform: scale(1.03); }
        @keyframes kycBtnPop { from { transform: scale(1); } 50% { transform: scale(.96); } to { transform: scale(1); } }
        .kyc-btn { padding: 9px 16px; border-radius: 9px; border: none; font-family: Vazirmatn, sans-serif;
          font-size: .8rem; font-weight: 800; cursor: pointer; transition: filter .15s ease; }
        .kyc-btn:active:not(:disabled) { animation: kycBtnPop .18s ease; }
        .kyc-btn:disabled { opacity: .55; cursor: not-allowed; }
        .kyc-btn.primary { background: var(--accent-600); color: var(--cream-50); }
        .kyc-btn.primary:hover:not(:disabled) { filter: brightness(1.08); }
        .kyc-btn.danger { background: rgba(160,69,69,.1); color: var(--danger); border: 1px solid rgba(160,69,69,.35); }
        .kyc-btn.ghost { background: transparent; color: var(--ink-700); border: 1px solid var(--cream-300); }
        .kyc-dialog h3 { margin: 0 0 12px; font-size: .95rem; color: var(--ink-900); }
        .kyc-dialog textarea { width: 100%; box-sizing: border-box; resize: vertical; padding: 12px;
          border-radius: 10px; border: 1px solid var(--cream-300); background: var(--cream-100);
          font-family: Vazirmatn, sans-serif; font-size: .84rem; color: var(--ink-900); outline: none; }
        .kyc-dialog textarea:focus { border-color: var(--accent-600); }
        @keyframes kycFadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes kycPopIn { from { opacity: 0; transform: scale(.94) translateY(8px); } to { opacity: 1; transform: none; } }
        .kyc-overlay { position: fixed; inset: 0; background: rgba(28,23,14,.45); backdrop-filter: blur(3px);
          z-index: 300; display: grid; place-items: center; animation: kycFadeIn .2s both; padding: 24px; }
        .kyc-dialog { background: var(--cream-50); border-radius: 16px; padding: 22px; width: min(430px, 100%);
          animation: kycPopIn .26s both cubic-bezier(.2,.7,.3,1); }
        @keyframes kycToastIn { from { opacity: 0; transform: translateY(14px) scale(.97); } to { opacity: 1; transform: none; } }
        .kyc-toast { position: fixed; bottom: 28px; right: 50%; transform: translateX(50%); z-index: 400;
          padding: 11px 22px; border-radius: 999px; font-family: Vazirmatn, sans-serif; font-weight: 800;
          font-size: .84rem; animation: kycToastIn .3s cubic-bezier(.2,.7,.3,1) both; }
        .kyc-toast.ok { background: var(--success); color: var(--cream-50); }
        .kyc-toast.bad { background: var(--danger); color: var(--cream-50); }
        @media (max-width: 960px) { .kyc-detail { width: min(760px, 96vw); padding: 16px; border-radius: 16px; } }
      `}</style>
    </div>
  );
}

function isKycMedia(src?: string | null) {
  return Boolean(src && src !== 'draft');
}

function DocCard({ label, src, onZoom, round }: { label: string; src?: string | null; onZoom: () => void; round?: boolean }) {
  if (!isKycMedia(src)) {
    return (
      <div className="kyc-doc">
        <div className="kyc-doc-label">{label}</div>
        <div className="kyc-doc-media" style={{ display: 'grid', placeItems: 'center', cursor: 'default', color: 'var(--ink-300)', fontSize: '.72rem', fontWeight: 800 }}>ثبت نشده</div>
      </div>
    );
  }
  return (
    <div className="kyc-doc">
      <div className="kyc-doc-label">{label}</div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="kyc-doc-media" src={src!} alt={label} onClick={onZoom} loading="lazy" style={round ? { borderRadius: '50%', aspectRatio: '1', objectFit: 'cover', margin: '8px auto 12px', width: '72%', height: 'auto' } : undefined} />
    </div>
  );
}
