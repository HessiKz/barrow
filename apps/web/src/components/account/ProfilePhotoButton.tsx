'use client';

import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { compressImage } from '@/lib/courier/kyc-compress';
import { ME_QUERY_KEY } from '@/lib/auth/me';
import { apiFetch, errorMessage } from '@/lib/http/api';
import { CameraIcon } from '@/components/icons/v2';
import { toast } from '@/components/ui/toast';
import styles from './account.module.css';

export function ProfilePhotoButton({
  hasPhoto,
  name,
  className,
}: {
  hasPhoto?: boolean;
  name?: string;
  className?: string;
}) {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [bust, setBust] = useState(0);
  const [broken, setBroken] = useState(false);
  const initial = (name || 'ب').trim().slice(0, 1);
  const showPhoto = Boolean(hasPhoto) && !broken;

  const onPick = async (file: File | undefined) => {
    if (!file || busy) return;
    setBusy(true);
    try {
      const compact = await compressImage(file, 720);
      const form = new FormData();
      form.append('file', compact, file.name || 'avatar.webp');
      await apiFetch('/api/auth/avatar', { method: 'POST', body: form });
      setBroken(false);
      setBust(Date.now());
      await qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
      toast.success('عکس پروفایل ذخیره شد');
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      className={className ? `${styles.avatar} ${className}` : styles.avatar}
      onClick={() => inputRef.current?.click()}
      disabled={busy}
      aria-label={showPhoto ? 'تغییر عکس پروفایل' : 'افزودن عکس پروفایل'}
    >
      {showPhoto ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          // An image that failed before the page became interactive sends no error event.
          ref={(img) => {
            if (img?.complete && img.naturalWidth === 0) setBroken(true);
          }}
          src={`/api/auth/avatar${bust ? `?t=${bust}` : ''}`}
          alt=""
          onError={() => setBroken(true)}
        />
      ) : (
        <span aria-hidden="true">{initial}</span>
      )}
      <span className={styles.avatarBadge} aria-hidden="true">
        <CameraIcon size={14} />
      </span>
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
    </button>
  );
}
