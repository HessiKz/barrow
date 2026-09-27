'use client';

import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { compressImage } from '@/lib/courier/kyc-compress';
import { ME_QUERY_KEY } from '@/lib/auth/me';

export function ProfilePhotoButton({
  hasPhoto,
  name,
}: {
  hasPhoto?: boolean;
  name?: string;
}) {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [bust, setBust] = useState(0);
  const initial = (name || 'ب').trim().slice(0, 1);

  const onPick = async (file: File | undefined) => {
    if (!file || busy) return;
    setErr('');
    setBusy(true);
    try {
      const compact = await compressImage(file, 720);
      const form = new FormData();
      form.append('file', compact, file.name || 'avatar.webp');
      const res = await fetch('/api/auth/avatar', { method: 'POST', body: form });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((json as { error?: string }).error || 'آپلود نشد');
      setBust(Date.now());
      await qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'آپلود نشد');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <button
        type="button"
        className="bx-avatar-btn"
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        aria-label="تغییر عکس پروفایل"
      >
        {hasPhoto ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/auth/avatar${bust ? `?t=${bust}` : ''}`} alt="" />
        ) : (
          <span>{initial}</span>
        )}
        <em>{busy ? '…' : 'عکس'}</em>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          void onPick(file);
        }}
      />
      {err ? <p className="bx-avatar-err">{err}</p> : null}
    </div>
  );
}
