'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@/lib/motion/navigation';
import { AppHeader } from '@/components/snapp/AppHeader';
import { AdminPanelButton } from '@/components/layouts/AdminPanelButton';
import { GarageIcon } from '@/components/icons/NavIcons';
import { TierIcon, type TierVisual } from '@/components/icons/TierIcon';
import { kycLabel, kycTone, useMe } from '@/lib/auth/me';
import { listVehicles, tierLabel } from '@/lib/courier/vehicles';

type CourierProfileResponse = {
  tier?: string;
  kycStatus?: string;
  rejectionReason?: string | null;
  selfiePhotoUrl?: string | null;
  nationalIdNumber?: string | null;
  foreignNationalCode?: string | null;
  totalTrips?: number;
  rating?: number | null;
  createdAt?: string;
};

function maskPhone(phone?: string) {
  if (!phone) return '—';
  return phone.length >= 11 ? `${phone.slice(0, 4)}•••${phone.slice(-4)}` : phone;
}

function maskId(id?: string | null) {
  if (!id) return 'ثبت نشده';
  return `••••••${id.slice(-4)}`;
}

export default function CourierProfile() {
  const router = useRouter();
  const { data: me } = useMe();
  const { data: courier } = useQuery({
    queryKey: ['courier-profile'],
    queryFn: async (): Promise<CourierProfileResponse | null> => {
      const res = await fetch('/api/courier/profile');
      if (res.status === 404) return null;
      return (await res.json()) as CourierProfileResponse;
    },
  });
  const { data: vehicles } = useQuery({ queryKey: ['courier-vehicles'], queryFn: listVehicles });

  const name = me?.fullName || 'سفیر';
  const initials = (me?.fullName || 'س')
    .split(' ')
    .map((s) => s[0])
    .join('')
    .slice(0, 2);
  const activeVehicle = vehicles?.find((v) => v.isActive);
  const tier = activeVehicle?.tier || courier?.tier || me?.courier?.tier || 'on_foot';
  const selfie = courier?.selfiePhotoUrl && courier.selfiePhotoUrl !== 'draft' ? courier.selfiePhotoUrl : null;
  const status = courier?.kycStatus ?? me?.courier?.kycStatus;
  const tone = kycTone(status);
  const memberSince = courier?.createdAt
    ? new Date(courier.createdAt).toLocaleDateString('fa-IR', { year: 'numeric', month: 'short' })
    : '—';

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/courier-login');
  };

  return (
    <>
      <AppHeader title="حساب سفیر" brand={false} backHref="/courier" right={<AdminPanelButton />} />
      <div className="bx-page bx-stagger">
        <section className="bx-profile-card">
          <div className="bx-profile-avatar">
            {selfie ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={selfie} alt="" />
            ) : (
              <span>{initials}</span>
            )}
          </div>
          <div className="bx-profile-id">
            <div className="bx-profile-name">{name}</div>
            <div className="bx-profile-tags">
              <span className="bx-badge">{tierLabel(tier)}</span>
              <span className={`bx-badge bx-badge-${tone === 'ok' ? 'ok' : tone === 'bad' ? 'bad' : 'wait'}`}>
                {me?.isAdmin && status !== 'approved' ? 'ادمین · بدون نیاز به احراز' : kycLabel(status)}
              </span>
            </div>
          </div>
        </section>

        <div className="bx-stat-grid">
          <div className="bx-stat">
            <div className="bx-stat-val accent">{(courier?.totalTrips ?? 0).toLocaleString('fa-IR')}</div>
            <div className="bx-stat-label">سفرها</div>
          </div>
          <div className="bx-stat">
            <div className="bx-stat-val">{courier?.rating ? courier.rating.toLocaleString('fa-IR', { maximumFractionDigits: 1 }) : '—'}</div>
            <div className="bx-stat-label">امتیاز</div>
          </div>
          <div className="bx-stat">
            <div className="bx-stat-val bx-stat-val-sm">{memberSince}</div>
            <div className="bx-stat-label">عضو از</div>
          </div>
        </div>

        <AdminPanelButton variant="row" />

        <div className="bx-section-title">وسیله و فعالیت</div>
        <Link href="/courier/vehicles" className="bx-garage-row">
          <span className="bx-garage-row-art" aria-hidden="true">
            <TierIcon tier={tier as TierVisual} size={44} />
          </span>
          <span className="bx-garage-row-text">
            <strong>
              <GarageIcon size={16} /> گاراژ من
            </strong>
            <small>
              {vehicles === undefined
                ? 'در حال بارگذاری…'
                : vehicles.length === 0
                  ? 'هنوز وسیله‌ای ثبت نکرده‌ای'
                  : `${vehicles.length.toLocaleString('fa-IR')} وسیله · فعال: ${activeVehicle?.title || tierLabel(activeVehicle?.tier)}`}
            </small>
          </span>
          <span className="bx-garage-row-chev" aria-hidden="true">‹</span>
        </Link>

        <div className="bx-settings-group">
          <div className="bx-settings-item">
            <span>وضعیت احراز هویت</span>
            <span className={`bx-badge bx-badge-${tone === 'ok' ? 'ok' : tone === 'bad' ? 'bad' : 'wait'}`}>{kycLabel(status)}</span>
          </div>
          {status === 'rejected' && courier?.rejectionReason ? (
            <div className="bx-settings-note">دلیل: {courier.rejectionReason}</div>
          ) : null}
          {status === 'rejected' ? (
            <Link href="/courier/kyc/rejected" className="bx-settings-item is-link">
              <span>ارسال مجدد مدارک</span>
              <span className="chev">‹</span>
            </Link>
          ) : null}
        </div>

        <div className="bx-section-title">اطلاعات کاربری</div>
        <div className="bx-settings-group">
          <div className="bx-settings-item">
            <span>شماره موبایل</span>
            <span className="bx-settings-value" dir="ltr">
              {maskPhone(me?.phone)}
            </span>
          </div>
          <div className="bx-settings-item">
            <span>{courier?.foreignNationalCode ? 'کد اتباع' : 'کد ملی'}</span>
            <span className="bx-settings-value" dir="ltr">
              {maskId(courier?.nationalIdNumber || courier?.foreignNationalCode)}
            </span>
          </div>
        </div>

        <div className="bx-section-title">حساب</div>
        <div className="bx-settings-group">
          <Link href="/courier/settings" className="bx-settings-item is-link">
            <span>ویرایش پروفایل و رمز عبور</span>
            <span className="chev">‹</span>
          </Link>
          <Link href="/courier/terms" className="bx-settings-item is-link">
            <span>قوانین سفیران</span>
            <span className="chev">‹</span>
          </Link>
          <button type="button" className="bx-settings-item is-link is-danger" onClick={() => void handleLogout()}>
            <span>خروج از حساب</span>
            <span className="chev">‹</span>
          </button>
        </div>
      </div>
    </>
  );
}
