'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { toPersianDigits } from '@barrow/types';
import { apiFetch, errorMessage } from '@/lib/http/api';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { toast } from '@/components/ui/toast';
import styles from '@/components/account/account.module.css';

const MIN_LENGTH = 8;

/**
 * Set or change the password used by password sign-in. Used by the sender,
 * courier and admin settings, so the props stay as they are.
 */
export function PasswordCard({ hasPassword: hasPasswordProp, onSaved }: { hasPassword?: boolean; onSaved?: () => void }) {
  const [hasPassword, setHasPassword] = useState(!!hasPasswordProp);
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setHasPassword(!!hasPasswordProp);
  }, [hasPasswordProp]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError('');
    if (password.length < MIN_LENGTH) {
      setError(`رمز عبور باید حداقل ${toPersianDigits(MIN_LENGTH)} کاراکتر باشد.`);
      return;
    }
    if (password !== confirm) {
      setError('تکرار رمز با رمز جدید یکی نیست.');
      return;
    }
    if (hasPassword && !currentPassword) {
      setError('رمز فعلی را وارد کنید.');
      return;
    }
    setLoading(true);
    try {
      await apiFetch('/api/auth/password', {
        method: 'PUT',
        json: { password, ...(hasPassword ? { currentPassword } : {}) },
      });
      setHasPassword(true);
      setCurrentPassword('');
      setPassword('');
      setConfirm('');
      toast.success('رمز عبور ذخیره شد');
      onSaved?.();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  };

  const mismatch = confirm.length > 0 && password !== confirm;

  return (
    <form className={styles.stack} onSubmit={handleSave} noValidate>
      <p className={styles.help}>
        با رمز عبور می‌توانید بدون کد پیامکی وارد شوید. ورود با پیامک همچنان فعال است.
      </p>
      {hasPassword ? (
        <Field label="رمز فعلی">
          <Input
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
        </Field>
      ) : null}
      <Field label={hasPassword ? 'رمز جدید' : 'رمز عبور'} hint={`حداقل ${toPersianDigits(MIN_LENGTH)} کاراکتر`}>
        <Input
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </Field>
      <Field label="تکرار رمز جدید" error={mismatch ? 'با رمز بالا یکی نیست.' : undefined}>
        <Input
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
      </Field>
      {error ? (
        <p className={styles.formError} role="alert">
          {error}
        </p>
      ) : null}
      <Button type="submit" variant="secondary" block loading={loading}>
        {hasPassword ? 'به‌روزرسانی رمز' : 'ذخیره رمز'}
      </Button>
    </form>
  );
}
