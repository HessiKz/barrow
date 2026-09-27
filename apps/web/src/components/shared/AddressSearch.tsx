'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  distanceMeters,
  loadRecentPlaces,
  rememberPlace,
  useAddressSearch,
  type SearchResult,
} from '@/lib/maps/search';

function formatDistance(m: number) {
  if (m < 1000) return `${(Math.round(m / 10) * 10).toLocaleString('fa-IR')} م`;
  return `${Number((m / 1000).toFixed(m < 10_000 ? 1 : 0)).toLocaleString('fa-IR')} ک.م`;
}

/** Highlights the typed query inside a result label. */
function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  const i = q ? text.indexOf(q) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

/**
 * Snapp-style full-screen place search. Picking a result only previews it:
 * the caller moves the map pin there and the user still confirms explicitly.
 */
export function PlaceSearchOverlay({
  open,
  onClose,
  onPick,
  bias,
  placeholder = 'جستجوی مکان، خیابان یا محله',
  kind = 'origin',
}: {
  open: boolean;
  onClose: () => void;
  onPick: (result: SearchResult) => void;
  bias?: { lat: number; lng: number } | null;
  placeholder?: string;
  kind?: 'origin' | 'dest';
}) {
  const { query, setQuery, results, loading, error, clear } = useAddressSearch(bias);
  const [recent, setRecent] = useState<SearchResult[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setRecent(loadRecentPlaces());
    const t = window.setTimeout(() => inputRef.current?.focus(), 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) clear();
    // clear is recreated each render; only reset when the overlay closes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  const pick = (r: SearchResult) => {
    rememberPlace(r);
    onPick(r);
    onClose();
  };

  const typed = query.trim().length >= 2;
  const list = typed ? results : recent;

  return createPortal(
    <div className="bx-psearch" dir="rtl" role="dialog" aria-modal="true" aria-label="جستجوی مکان">
      <div className="bx-psearch-bar">
        <button type="button" className="bx-psearch-back" onClick={onClose} aria-label="بستن جستجو">
          ›
        </button>
        <span className={`bx-psearch-dot is-${kind}`} aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && results[0]) pick(results[0]);
          }}
          placeholder={placeholder}
          className="bx-psearch-input"
        />
        {query ? (
          <button type="button" className="bx-psearch-clear" onClick={() => setQuery('')} aria-label="پاک کردن">
            ×
          </button>
        ) : null}
        {loading ? <span className="bx-psearch-spin" aria-hidden="true" /> : null}
      </div>

      <div className="bx-psearch-body">
        {!typed && recent.length > 0 ? <div className="bx-psearch-caption">جستجوهای اخیر</div> : null}
        {!typed && recent.length === 0 ? (
          <div className="bx-psearch-empty">
            نام مکان، خیابان یا محله را بنویسید.
            <small>بعد از انتخاب، پین روی نقشه می‌رود و با زدن روی پین تأیید می‌کنید.</small>
          </div>
        ) : null}
        {typed && !loading && !error && results.length === 0 ? (
          <div className="bx-psearch-empty">
            نتیجه‌ای پیدا نشد.
            <small>املای دیگری امتحان کنید یا روی نقشه جابه‌جا شوید.</small>
          </div>
        ) : null}
        {error ? <div className="bx-psearch-empty is-error">{error}</div> : null}
        <ul className="bx-psearch-list">
          {list.map((r, i) => (
            <li key={`${r.lat}-${r.lng}-${i}`} style={{ animationDelay: `${Math.min(i, 8) * 28}ms` }}>
              <button type="button" className="bx-psearch-item" onClick={() => pick(r)}>
                <span className={`bx-psearch-item-icon${typed ? '' : ' is-recent'}`} aria-hidden="true">
                  {typed ? (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21z" />
                      <circle cx="12" cy="10" r="2.4" />
                    </svg>
                  ) : (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                      <circle cx="12" cy="12" r="8.5" />
                      <path d="M12 7.5V12l3 2" />
                    </svg>
                  )}
                </span>
                <span className="bx-psearch-item-text">
                  <strong>{typed ? <Highlight text={r.label} query={query} /> : r.label}</strong>
                  {r.address ? <small>{r.address}</small> : null}
                </span>
                {bias ? <span className="bx-psearch-item-dist">{formatDistance(distanceMeters(bias, r))}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>,
    document.body,
  );
}

export default PlaceSearchOverlay;
