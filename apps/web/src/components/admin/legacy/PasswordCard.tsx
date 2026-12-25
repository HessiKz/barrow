'use client';

import { useEffect, useState } from 'react';

export function PasswordCard({ hasPassword: hasPasswordProp }: { hasPassword?: boolean }) {
  const [hasPassword, setHasPassword] = useState(!!hasPasswordProp);
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setHasPassword(!!hasPasswordProp);
  }, [hasPasswordProp]);

  const handleSave = async () => {
    setError('');
    setOk('');
    if (password.length < 8) {
      setError('رمز عبور باید حداقل ۸ کاراکتر باشد');
      return;
    }
    if (password !== confirm) {
      setError('تکرار رمز با رمز جدید یکی نیست');
      return;
    }
    if (hasPassword && !currentPassword) {
      setError('رمز فعلی را وارد کنید');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/auth/password', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password,
          ...(hasPassword ? { currentPassword } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? 'ذخیره رمز ناموفق بود');
        return;
      }
      setHasPassword(true);
      setCurrentPassword('');
      setPassword('');
      setConfirm('');
      setOk('رمز عبور ذخیره شد. از این به بعد می‌توانید بدون پیامک وارد شوید.');
    } catch {
      setError('ارتباط با سرور برقرار نشد');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="adl-panel" style={{ marginBottom: 16 }}>
      <div style={{ fontWeight: 800, color: 'var(--ink-900)', marginBottom: 6 }}>
        {hasPassword ? 'تغییر رمز عبور' : 'تنظیم رمز عبور'}
      </div>
      <p style={{ fontSize: '0.78rem', color: 'var(--ink-500)', marginBottom: 12, lineHeight: 1.7 }}>
        با داشتن رمز می‌توانید از صفحه ورود، بدون کد پیامک وارد شوید. ورود با پیامک همچنان فعال است.
      </p>
      {error ? <div className="adl-auth-error">{error}</div> : null}
      {ok ? <div className="adl-auth-ok">{ok}</div> : null}
      {hasPassword ? (
        <>
          <label className="adl-auth-label" htmlFor="pw-current">
            رمز فعلی
          </label>
          <input
            id="pw-current"
            className="adl-auth-input"
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
        </>
      ) : null}
      <label className="adl-auth-label" htmlFor="pw-new" style={{ marginTop: 12 }}>
        رمز جدید
      </label>
      <input
        id="pw-new"
        className="adl-auth-input"
        type="password"
        autoComplete="new-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <label className="adl-auth-label" htmlFor="pw-confirm" style={{ marginTop: 12 }}>
        تکرار رمز جدید
      </label>
      <input
        id="pw-confirm"
        className="adl-auth-input"
        type="password"
        autoComplete="new-password"
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
      />
      <button type="button" className="adl-auth-cta" onClick={handleSave} disabled={loading} style={{ marginTop: 14 }}>
        {loading ? 'در حال ذخیره…' : hasPassword ? 'به‌روزرسانی رمز' : 'ذخیره رمز'}
      </button>
    </div>
  );
}
