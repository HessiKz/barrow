'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatJalaliPretty, toPersianDigits } from '@barrow/types';
import { AdminEmpty, AdminError, AdminPage } from '@/components/admin/AdminPage';
import { ROLE_FA } from '@/lib/admin/labels';

type Row = { id: string; fullName: string; phone: string; role: string; isActive: boolean; createdAt: string };

export default function Users() {
  const [role, setRole] = useState('');
  const { data, isLoading, isError } = useQuery<{ items: Row[] }>({
    queryKey: ['admin-users', role],
    queryFn: async () => {
      const res = await fetch(`/api/admin/users?role=${encodeURIComponent(role)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'خطا');
      return json;
    },
  });
  const items = data?.items ?? [];

  return (
    <AdminPage num="۱۸" title="کاربران سیستم" desc="حساب‌های واقعی ثبت‌شده در سامانه">
      <div className="chips">
        {[['','همه'],['admin','ادمین'],['courier','سفیر'],['customer','فرستنده']].map(([k, l]) => (
          <button key={k} type="button" className={`chip${role === k ? ' active' : ''}`} onClick={() => setRole(k)}>{l}</button>
        ))}
      </div>
      {isError ? <AdminError text="دریافت کاربران ناموفق بود." /> : null}
      {isLoading ? <AdminEmpty text="در حال بارگذاری…" /> : items.length === 0 ? <AdminEmpty text="کاربری نیست." /> : (
        <table className="table">
          <thead><tr><th>نام</th><th>شماره</th><th>نقش</th><th>تاریخ عضویت</th><th>وضعیت</th></tr></thead>
          <tbody>
            {items.map((u) => (
              <tr key={u.id}>
                <td>{u.fullName}</td>
                <td>{toPersianDigits(u.phone)}</td>
                <td>{ROLE_FA[u.role] || u.role}</td>
                <td>{formatJalaliPretty(u.createdAt)}</td>
                <td><span className={`badge ${u.isActive ? 'success' : 'muted'}`}>{u.isActive ? 'فعال' : 'غیرفعال'}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </AdminPage>
  );
}
