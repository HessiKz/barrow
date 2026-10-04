'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@/lib/motion/navigation';
import { PasswordCard } from '@/components/auth/PasswordCard';
import { logoutAndRefresh } from '@/lib/auth/session-sync';

export default function Profile() {
  const router = useRouter();
  const qc = useQueryClient();
  const { data: user } = useQuery({
    queryKey: ['auth-me'],
    queryFn: async () => (await fetch('/api/auth/me')).json(),
  });

  const handleLogout = async () => {
    await logoutAndRefresh(qc);
    router.replace('/login');
  };

  return (
    <>
      <div className="sec">
        <div className="sec-num">۲۰</div>
        <div className="sec-name">پروفایل و خروج</div>
        <div className="sec-desc">تنظیمات حساب ادمین</div>
      </div>
      <div className="card" style={{ maxWidth: 500 }}>
        <div className="card-title">اطلاعات حساب</div>
        {[
          { l: 'نام', v: user?.fullName || 'ادمین بارو' },
          { l: 'شماره موبایل', v: user?.phone || '—' },
          { l: 'نقش', v: 'ادمین' },
        ].map((s, i) => (
          <div
            key={s.l}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              padding: '10px 0',
              borderBottom: i < 2 ? '1px solid var(--cream-200)' : 'none',
            }}
          >
            <span style={{ fontSize: '.82rem', color: 'var(--ink-500)' }}>{s.l}</span>
            <span style={{ fontSize: '.82rem', fontWeight: 600, color: 'var(--ink-900)' }}>{s.v}</span>
          </div>
        ))}
      </div>
      <div style={{ maxWidth: 500, marginTop: 16 }}>
        <PasswordCard hasPassword={!!user?.hasPassword} />
      </div>
      <div className="card" style={{ maxWidth: 500, marginTop: 16 }}>
        <button className="btn btn-outline danger" style={{ width: '100%' }} type="button" onClick={handleLogout}>
          خروج از حساب
        </button>
      </div>
      <style>{`.sec{display:flex;align-items:center;gap:12px;margin-bottom:24px}.sec-num{width:40px;height:40px;background:var(--accent-600);color:var(--cream-50);border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:1.1rem;font-weight:800}.sec-name{font-size:1.4rem;font-weight:800;color:var(--ink-900)}.sec-desc{font-size:.82rem;color:var(--ink-500);margin-right:8px}.card{background:var(--cream-50);border:1px solid var(--cream-300);border-radius:8px;padding:20px}.card-title{font-size:.85rem;font-weight:700;color:var(--ink-900);margin-bottom:16px;padding-bottom:12px;border-bottom:1px solid var(--cream-200)}.btn{display:inline-flex;align-items:center;justify-content:center;padding:10px 18px;border:none;border-radius:8px;font-family:'Vazirmatn',sans-serif;font-size:.82rem;font-weight:700;cursor:pointer}.btn-outline{background:var(--cream-50);color:var(--ink-900);border:1px solid var(--cream-300)}.btn-outline.danger{border-color:var(--danger);color:var(--danger)}`}</style>
    </>
  );
}
