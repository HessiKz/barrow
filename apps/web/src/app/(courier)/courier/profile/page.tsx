'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@/lib/motion/navigation';
import { SkyField } from '@/components/ui/sky-field';
import { ListRow, Surface } from '@/components/ui/surface';
import { StatusBadge } from '@/components/ui/status-badge';
import { VehicleIcon } from '@/components/ui/vehicle-icon';
import { DateText } from '@/components/ui/date-text';
import { Button } from '@/components/ui/button';
import { SkeletonPage } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import { ProfilePhotoButton } from '@/components/account/ProfilePhotoButton';
import { useMe } from '@/lib/auth/me';
import { logoutAndRefresh } from '@/lib/auth/session-sync';
import { listVehicles, tierLabel } from '@/lib/courier/vehicles';
import { persianDigits } from '@/lib/courier/jalali';
import { COURIER_PROFILE_KEY, getCourierProfile, tierChoiceLabel, type CourierProfile } from '@/lib/courier/register-api';
import { toast } from '@/components/ui/toast';
import { BankIcon, LogoutIcon, PhoneIcon, RadarIcon, SettingsIcon, ShieldIcon, TruckIcon } from '@/components/icons/v2';
import styles from './profile.module.css';

const KYC_LINK: Record<string, string> = {
  pending: '/courier/kyc/pending',
  needs_in_person_review: '/courier/kyc/pending',
  rejected: '/courier/kyc/rejected',
};

export default function CourierProfile() {
  const router = useRouter();
  const qc = useQueryClient();
  const me = useMe();
  const profileQ = useQuery({ queryKey: COURIER_PROFILE_KEY, queryFn: getCourierProfile });
  const vehiclesQ = useQuery({ queryKey: ['courier-vehicles'], queryFn: listVehicles });

  const p = profileQ.data as CourierProfile | null | undefined;
  const vehicles = vehiclesQ.data;
  const active = vehicles?.find((v) => v.isActive);
  const status = p?.kycStatus ?? me.data?.courier?.kycStatus;
  const name = me.data?.fullName || p?.fullName || '';
  const phone = me.data?.phone || p?.phone || '';

  if (profileQ.isPending && !me.data) return <SkeletonPage />;
  if (profileQ.error && !p) {
    return <ErrorState error={profileQ.error} onRetry={() => void profileQ.refetch()} />;
  }

  const logout = async () => {
    try {
      await logoutAndRefresh(qc);
      router.replace('/courier-login');
    } catch {
      toast.error('خروج انجام نشد. دوباره تلاش کنید.');
    }
  };

  const vehicleSubtitle = vehiclesQ.isPending
    ? 'در حال بارگذاری…'
    : vehiclesQ.error
      ? 'فهرست وسیله‌ها بارگذاری نشد'
      : active
        ? `${tierLabel(active.tier)} · ${persianDigits(vehicles?.length ?? 0)} وسیله در گاراژ`
        : vehicles?.length
          ? 'یکی از وسیله‌ها را فعال کنید'
          : `فعالیت شما: ${tierChoiceLabel(p?.tier)}. وسیله‌ای ثبت کنید`;

  return (
    <>
      <SkyField
        tone="day"
        height={176}
        barTitle="حساب سفیر"
        children={
          <div className={styles.hero} aria-label="مشخصات">
            <ProfilePhotoButton hasPhoto={Boolean(me.data?.hasAvatar || p?.selfiePhotoUrl)} name={name || 'سفیر'} />
            <div className={styles.heroText}>
              <b className="ui-display">{name || 'سفیر بارو'}</b>
              <div className={styles.phone}>{persianDigits(phone)}</div>
              <div className={styles.meta}>
                <StatusBadge kind="kyc" status={status ?? undefined} />
                {p?.totalTrips !== undefined ? <span>{persianDigits(p.totalTrips)} سفر</span> : null}
              </div>
            </div>
          </div>
        }
      />

      <div className={`${styles.body} ui-stagger`}>
        <Surface tone="white" title="وسیله و فعالیت">
          <ul>
            <li>
              <ListRow
                href="/courier/vehicles"
                leading={
                  active ? (
                    <VehicleIcon tier={active.tier} size={44} />
                  ) : p?.tier ? (
                    <VehicleIcon tier={p.tier} size={44} />
                  ) : (
                    <TruckIcon size={23} />
                  )
                }
                title={active ? active.title : vehiclesQ.isPending ? 'وسیله' : 'وسیلهٔ فعال ندارید'}
                subtitle={vehicleSubtitle}
              />
            </li>
          </ul>
        </Surface>

        <Surface tone="white" title="احراز هویت">
          <ul>
            <li>
              <ListRow
                href={KYC_LINK[status ?? ''] ?? '/courier/register/kyc'}
                icon={<ShieldIcon size={23} />}
                title="وضعیت احراز هویت"
                trailing={<StatusBadge kind="kyc" status={status ?? undefined} />}
                subtitle={
                  status === 'rejected'
                    ? p?.rejectionReason || 'دلیلی ثبت نشده است'
                    : status === 'approved'
                      ? 'سفارش‌های فعالیت شما نمایش داده می‌شود'
                      : undefined
                }
                wrap
              />
            </li>
            {p?.createdAt ? (
              <li>
                <ListRow icon={<RadarIcon size={23} />} title="عضو از" subtitle={<DateText value={p.createdAt} mode="date" />} />
              </li>
            ) : null}
          </ul>
        </Surface>

        <Surface tone="white" title="حساب و پرداخت">
          <ul>
            <li>
              <ListRow href="/courier/settings/bank" icon={<BankIcon size={23} />} title="اطلاعات بانکی" subtitle="کارت و شبا برای واریز درآمد" />
            </li>
            <li>
              <ListRow href="/courier/settings/phone" icon={<PhoneIcon size={23} />} title="تغییر شماره موبایل" subtitle="با درخواست به پشتیبانی" />
            </li>
            <li>
              <ListRow href="/courier/settings" icon={<SettingsIcon size={23} />} title="تنظیمات" subtitle="رمز، اعلان‌ها، قوانین و پشتیبانی" />
            </li>
          </ul>
        </Surface>

        <div className={styles.logout}>
          <ul>
            <li>
              <ListRow
                danger
                icon={<LogoutIcon size={23} />}
                title="خروج از حساب"
                onClick={() => void logout()}
              />
            </li>
          </ul>
        </div>
      </div>
    </>
  );
}
