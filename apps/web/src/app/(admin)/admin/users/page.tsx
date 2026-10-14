'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatJalaliPretty, toPersianDigits } from '@barrow/types';
import { AdminEmpty, AdminError, AdminPage } from '@/components/admin/AdminPage';
import { ROLE_FA } from '@/lib/admin/labels';

type Row = { id: string; fullName: string; phone: string; role: string; isActive: boolean; createdAt: string };

export default function Users() {
  const qc = useQueryClient();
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
  const toggle = useMutation({
    mutationFn: async ({ id, active }: { id: string; active: boolean }) => {
      const res = await fetch(`/api/admin/users/${id}/active`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'انجام نشد');
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['admin-users'] }),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/admin/users/${id}`, { method: 'DELETE' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'حذف نشد');
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['admin-users'] }),
  });
  const items = data?.items ?? [];
  const err = (toggle.error || remove.error) as Error | null;

  return (
    <AdminPage num="۱۸" title="کاربران سیستم" desc="حساب‌های واقعی ثبت‌شده در سامانه">
      <div className="chips">
        {[['','همه'],['admin','ادمین'],['courier','سفیر'],['customer','فرستنده']].map(([k, l]) => (
          <button key={k} type="button" className={`chip${role === k ? ' active' : ''}`} onClick={() => setRole(k)}>{l}</button>
        ))}
      </div>
      {isError ? <AdminError text="دریافت کاربران ناموفق بود." /> : null}
      {err ? <AdminError text={err.message} /> : null}
      {isLoading ? <AdminEmpty text="در حال بارگذاری…" /> : items.length === 0 ? <AdminEmpty text="کاربری نیست." /> : (
        <table className="table">
          <thead><tr><th>نام</th><th>شماره</th><th>نقش</th><th>تاریخ عضویت</th><th>وضعیت</th><th></th></tr></thead>
          <tbody>
            {items.map((u) => (
              <tr key={u.id}>
                <td>{u.fullName}</td>
                <td>{toPersianDigits(u.phone)}</td>
                <td>{ROLE_FA[u.role] || u.role}</td>
                <td>{formatJalaliPretty(u.createdAt)}</td>
                <td><span className={`badge ${u.isActive ? 'success' : 'muted'}`}>{u.isActive ? 'فعال' : 'غیرفعال'}</span></td>
                <td>
                  <div className="btn-row" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline"
                      disabled={toggle.isPending}
                      onClick={() => toggle.mutate({ id: u.id, active: !u.isActive })}
                    >
                      {u.isActive ? 'غیرفعال‌سازی' : 'فعال‌سازی'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline"
                      disabled={remove.isPending}
                      onClick={() => {
                        if (window.confirm('این حساب حذف شود؟ شماره آزاد می‌شود و ورود ممکن نیست.')) remove.mutate(u.id);
                      }}
                    >
                      حذف
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </AdminPage>
  );
}
