'use client';

import { ArrowRightIcon, ClockIcon, CloseIcon, PinIcon, SearchIcon } from '@/components/icons/v2';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useOptionalLocation } from '@/components/geo/LocationProvider';
import { Button, IconButton, SkeletonList } from '@/components/ui';
import { useMe } from '@/lib/auth/me';
import { SESSION_EVENT } from '@/lib/auth/session-sync';
import {
  distanceMeters,
  foldPersian,
  loadRecentPlaces,
  rememberPlace,
  useAddressSearch,
  type SearchResult,
} from '@/lib/maps/search';
import { useModal } from '@/lib/ui/use-modal';
import styles from './AddressSearch.module.css';

export function formatDistance(m: number) {
  if (m < 1000) return `${(Math.round(m / 10) * 10).toLocaleString('fa-IR')} متر`;
  return `${Number((m / 1000).toFixed(m < 10_000 ? 1 : 0)).toLocaleString('fa-IR')} کیلومتر`;
}

/** Highlights the typed query inside a result label. */
function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  const i = q ? foldPersian(text).indexOf(foldPersian(q)) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

type Props = {
  onClose: () => void;
  onPick: (result: SearchResult) => void;
  bias?: { lat: number; lng: number } | null;
  placeholder?: string;
  kind?: 'origin' | 'dest';
};

/**
 * Full-screen place search. Picking a result only previews it: the caller moves
 * the map pin there and the user still confirms.
 */
export function PlaceSearchOverlay({ open, ...props }: Props & { open: boolean }) {
  if (!open || typeof document === 'undefined') return null;
  return createPortal(<SearchPanel open={open} {...props} />, document.body);
}

function SearchPanel({
  open,
  onClose,
  onPick,
  bias,
  placeholder = 'جستجوی مکان، خیابان یا محله',
  kind = 'origin',
}: Props & { open: boolean }) {
  // Without a map point to lean on, favour results near the user.
  const device = useOptionalLocation()?.coords;
  const here = bias ?? device;
  const { data: me, status: meStatus } = useMe();
  const { query, setQuery, results, loading, error, submit } = useAddressSearch(here);
  const [recent, setRecent] = useState<SearchResult[]>(loadRecentPlaces);
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useModal(ref, true, onClose);

  useEffect(() => {
    if (open) setRecent(loadRecentPlaces());
  }, [open, me?.id, meStatus]);

  useEffect(() => {
    const reload = () => setRecent(loadRecentPlaces());
    window.addEventListener(SESSION_EVENT, reload);
    return () => window.removeEventListener(SESSION_EVENT, reload);
  }, []);

  useEffect(() => inputRef.current?.focus(), []);

  const pick = (r: SearchResult) => {
    rememberPlace(r);
    onPick(r);
    onClose();
  };

  const typed = query.trim().length >= 2;
  const list = typed ? results : recent;

  return (
    <div ref={ref} tabIndex={-1} className={styles.screen} dir="rtl" role="dialog" aria-modal="true" aria-label="جستجوی مکان">
      <div className={styles.bar}>
        <IconButton label="بستن جستجو" onClick={onClose}>
          <ArrowRightIcon size={24} />
        </IconButton>
        <div className={styles.field}>
          {kind === 'dest' ? <PinIcon size={22} /> : <SearchIcon size={22} />}
          <input
            ref={inputRef}
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            aria-label={placeholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              if (!loading && results[0]) pick(results[0]);
              else submit();
            }}
            placeholder={placeholder}
          />
          {query ? (
            <IconButton
              label="پاک کردن"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
            >
              <CloseIcon size={20} />
            </IconButton>
          ) : null}
        </div>
      </div>

      <div className={styles.body} aria-busy={loading}>
        {!typed && recent.length > 0 ? <h2 className={styles.caption}>مکان‌های اخیر</h2> : null}
        {!typed && recent.length === 0 ? (
          <div className={styles.note}>
            <p>نام مکان، خیابان یا محله را بنویسید.</p>
            <small>بعد از انتخاب، پین روی نقشه می‌رود و همان‌جا تأیید می‌کنید.</small>
          </div>
        ) : null}
        {typed && loading && results.length === 0 ? <SkeletonList rows={4} /> : null}
        {typed && !loading && !error && results.length === 0 ? (
          <div className={styles.note} role="status">
            <p>نتیجه‌ای پیدا نشد.</p>
            <small>املای دیگری امتحان کنید یا پین را روی نقشه جابه‌جا کنید.</small>
            <Button variant="secondary" onClick={submit}>
              جستجوی گسترده‌تر
            </Button>
          </div>
        ) : null}
        {typed && error ? (
          <div className={styles.note} role="alert">
            <p>{error}</p>
            <Button variant="secondary" onClick={submit}>
              تلاش دوباره
            </Button>
          </div>
        ) : null}
        <ul className={`${styles.list} ui-stagger`}>
          {list.map((r, i) => (
            <li key={`${r.lat}-${r.lng}-${i}`}>
              <button type="button" className={styles.item} onClick={() => pick(r)}>
                <span className={styles.icon} aria-hidden="true">
                  {typed ? <PinIcon size={23} /> : <ClockIcon size={23} />}
                </span>
                <span className={styles.text}>
                  <strong>{typed ? <Highlight text={r.label} query={query} /> : r.label}</strong>
                  {r.address ? <small>{r.address}</small> : null}
                </span>
                {here ? <span className={styles.distance}>{formatDistance(distanceMeters(here, r))}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export default PlaceSearchOverlay;
