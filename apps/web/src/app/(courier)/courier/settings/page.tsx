'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@/lib/motion/navigation';
import { PasswordCard } from '@/components/auth/PasswordCard';
import { logoutAndRefresh } from '@/lib/auth/session-sync';
import { ReferralCard } from '@/components/account/ReferralCard';

function formatPhone(p: string) {
  if (p?.length === 11) return p.slice(0, 4) + '...' + p.slice(-4);
  return p;
}

export default function CourierSettings() {
  const router = useRouter();
  const qc = useQueryClient();
  const { data: user } = useQuery({
    queryKey: ['auth-me'],
    queryFn: async () => (await fetch('/api/auth/me')).json(),
  });
  const initial = user?.phone?.[0] || 'پ';
  const handleLogout = async () => {
    await logoutAndRefresh(qc);
    router.push('/courier-login');
  };

  return (
    <>
      <div className="hdr">
        <button className="back" type="button" onClick={() => window.history.back()}>
          ‹
        </button>
        <span className="hdr-title">تنظیمات</span>
      </div>
      <div className="profile-hdr">
        <div className="avatar">{initial}</div>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 800, color: 'var(--ink-900)' }}>{formatPhone(user?.phone) || '—'}</div>
          <div className="text-xs">سفیر</div>
        </div>
      </div>
      <div style={{ padding: '16px 20px 0' }}>
        <PasswordCard hasPassword={!!user?.hasPassword} />
        <div style={{ marginTop: 12 }}>
          <ReferralCard />
        </div>
      </div>
      <div className="settings-section">
        <div className="settings-section-title">اعلان‌ها</div>
        <div className="toggle-row">
          <div className="toggle-label">اعلان سفارش جدید</div>
          <div className="toggle on" />
        </div>
        <div className="toggle-row">
          <div className="toggle-label">اعلان‌های عملیاتی</div>
          <div className="toggle on" />
        </div>
        <div className="toggle-row">
          <div className="toggle-label">اعلان‌های تبلیغاتی</div>
          <div className="toggle" />
        </div>
      </div>
      <div className="settings-section">
        <div className="settings-section-title">حساب</div>
        <div className="settings-row">
          <div className="settings-row-text">ویرایش اطلاعات بانکی</div>
          <div className="chev">‹</div>
        </div>
        <div className="settings-row">
          <div className="settings-row-text">تغییر شماره موبایل</div>
          <div className="chev">‹</div>
        </div>
      </div>
      <div className="settings-section">
        <div className="settings-section-title">سایر</div>
        <div className="settings-row">
          <div className="settings-row-text">قوانین و شرایط سفیران</div>
          <div className="chev">‹</div>
        </div>
        <div className="settings-row">
          <div className="settings-row-text">درباره بارو</div>
          <div className="chev">‹</div>
        </div>
        <div className="settings-row">
          <div className="settings-row-text">تماس با پشتیبانی</div>
          <div className="chev">‹</div>
        </div>
        <div className="settings-row" onClick={handleLogout}>
          <div className="settings-row-text danger">خروج از حساب</div>
          <div className="chev">‹</div>
        </div>
      </div>
      <style>{`
.hdr{display:flex;align-items:center;padding:8px 20px 12px;border-bottom:1px solid var(--cream-200);gap:8px}.back{font-size:1.8rem;font-weight:600;color:var(--accent-600);cursor:pointer;line-height:1}.hdr-title{font-size:1rem;font-weight:800;color:var(--ink-900);flex:1}
.profile-hdr{display:flex;align-items:center;gap:14px;padding:16px 20px;border-bottom:1px solid var(--cream-200)}
.avatar{width:56px;height:56px;border-radius:50%;background:var(--cream-200);display:flex;align-items:center;justify-content:center;color:var(--ink-500);font-size:1.1rem;font-weight:700;flex-shrink:0}
.text-xs{font-size:0.72rem;color:var(--ink-500)}
.settings-section{padding:8px 20px 16px}.settings-section-title{font-size:.7rem;font-weight:700;color:var(--ink-500);letter-spacing:.08em;margin:12px 0 4px}
.settings-row{display:flex;align-items:center;padding:14px 0;border-bottom:1px solid var(--cream-200);gap:10px;cursor:pointer}.settings-row:last-child{border-bottom:none}
.settings-row-text{flex:1;font-size:.85rem;font-weight:600;color:var(--ink-900)}.settings-row-text.danger{color:var(--danger)}
.chev{color:var(--ink-300);font-size:1.2rem}
.toggle-row{display:flex;align-items:center;justify-content:space-between;padding:12px 0;border-bottom:1px solid var(--cream-200)}.toggle-row:last-child{border-bottom:none}
.toggle-label{font-size:.85rem;font-weight:600;color:var(--ink-900)}
.toggle{width:44px;height:24px;background:var(--cream-300);border-radius:999px;position:relative;cursor:pointer;flex-shrink:0}.toggle.on{background:var(--accent-600)}.toggle::after{content:'';position:absolute;top:2px;right:2px;width:20px;height:20px;background:var(--cream-50);border-radius:50%}.toggle.on::after{right:22px}
`}</style>
    </>
  );
}
