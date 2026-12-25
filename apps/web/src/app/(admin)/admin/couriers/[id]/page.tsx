'use client';

import Link from 'next/link';
import { use } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toPersianDigits } from '@barrow/types';
import { formatToman } from '@/lib/admin/format';
import { AdminEmpty, AdminError, AdminPage } from '@/components/admin/AdminPage';
import { KYC_FA, TIER_FA, badgeClass } from '@/lib/admin/labels';

type Detail = {
  userId: string;
  fullName: string;
  phone: string;
  tier: string;
  kycStatus: string;
  isOnline: boolean;
  rating?: number | null;
  totalTrips: number;
  earnings: number;
  nationalIdNumber?: string | null;
  selfiePhotoUrl?: string;
  nationalIdPhotoUrl?: string;
  vehiclePhotoUrl?: string | null;
  rejectionReason?: string | null;
  vehicles?: { id: string; title: string; tier: string; isActive: boolean }[];
};

function mediaSrc(url?: string | null) {
  if (!url || url === 'draft') return '';
  return url.startsWith('http') || url.startsWith('/api/') ? url : `/api/courier/media/${url.replace(/^\/+/, '')}`;
}

export default function CourierDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: c, isLoading, isError } = useQuery<Detail>({
    queryKey: ['admin-courier', id],
    queryFn: async () => {
      const res = await fetch(`/api/admin/couriers/${id}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'یافت نشد');
      return json;
    },
  });

  return (
    <AdminPage num="۸" title="جزئیات پیک" desc={c?.fullName || '—'}>
      {isLoading ? <AdminEmpty text="در حال بارگذاری…" /> : null}
      {isError ? <AdminError text="این سفیر پیدا نشد." /> : null}
      {c ? (
        <div className="grid-2">
          <div className="card">
            <div className="card-title">اطلاعات پیک</div>
            <table className="kv"><tbody>
              <tr><td>نام</td><td>{c.fullName}</td></tr>
              <tr><td>موبایل</td><td>{toPersianDigits(c.phone)}</td></tr>
              <tr><td>نوع فعالیت</td><td>{TIER_FA[c.tier] || c.tier}</td></tr>
              <tr><td>کد ملی</td><td>{c.nationalIdNumber ? toPersianDigits(c.nationalIdNumber) : '—'}</td></tr>
              <tr><td>امتیاز</td><td>{c.rating != null ? `★ ${toPersianDigits(c.rating.toFixed(1))}` : '—'}</td></tr>
              <tr><td>سفرها</td><td className="num">{toPersianDigits(c.totalTrips)}</td></tr>
              <tr><td>درآمد کل</td><td style={{ color: 'var(--accent-600)', fontWeight: 700 }}>{formatToman(c.earnings)}</td></tr>
              <tr><td>وضعیت</td><td><span className={`badge ${c.isOnline ? 'success' : 'muted'}`}>{c.isOnline ? 'آنلاین' : 'آفلاین'}</span></td></tr>
              <tr><td>احراز</td><td><span className={`badge ${badgeClass(c.kycStatus)}`}>{KYC_FA[c.kycStatus] || c.kycStatus}</span></td></tr>
            </tbody></table>
            {c.rejectionReason ? <p style={{ color: 'var(--danger)', fontSize: '.8rem' }}>{c.rejectionReason}</p> : null}
            <div className="btn-row" style={{ marginTop: 12 }}>
              <Link className="btn btn-sm btn-primary" href="/admin/kyc">بررسی احراز هویت</Link>
            </div>
          </div>
          <div className="card">
            <div className="card-title">مدارک و وسیله‌ها</div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
              <Doc src={mediaSrc(c.nationalIdPhotoUrl)} label="کارت ملی" />
              <Doc src={mediaSrc(c.selfiePhotoUrl)} label="سلفی" />
              <Doc src={mediaSrc(c.vehiclePhotoUrl)} label="وسیله" />
            </div>
            {(c.vehicles ?? []).length === 0 ? <p style={{ fontSize: '.8rem', color: 'var(--ink-500)' }}>وسیله‌ای ثبت نشده.</p> : (
              <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
                {c.vehicles!.map((v) => (
                  <li key={v.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--cream-200)', fontSize: '.82rem' }}>
                    {v.title} · {TIER_FA[v.tier] || v.tier} {v.isActive ? '· فعال' : ''}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </AdminPage>
  );
}

function Doc({ src, label }: { src: string; label: string }) {
  return (
    <div style={{ width: 120, height: 80, background: 'var(--cream-200)', borderRadius: 6, overflow: 'hidden', display: 'grid', placeItems: 'center', fontSize: '.72rem', color: 'var(--ink-500)' }}>
      {src ? <img src={src} alt={label} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : label}
    </div>
  );
}
