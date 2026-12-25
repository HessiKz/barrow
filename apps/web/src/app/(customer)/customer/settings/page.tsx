'use client';

import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import {
  BellIcon,
  CloseIcon,
  FileIcon,
  GiftIcon,
  LockIcon,
  LogoutIcon,
  PencilIcon,
  PhoneIcon,
  SmartphoneIcon,
  SupportIcon,
} from '@/components/icons/v2';
import { useRouter } from '@/lib/motion/navigation';
import { toPersianDigits } from '@barrow/types';
import { PasswordCard } from '@/components/auth/PasswordCard';
import { AdminPanelButton } from '@/components/layouts/AdminPanelButton';
import { ProfilePhotoButton } from '@/components/account/ProfilePhotoButton';
import { ReferralCard } from '@/components/account/ReferralCard';
import { PushSettingRow } from '@/components/pwa/PushSettingRow';
import { InstallRow } from '@/components/pwa/InstallRow';
import { logoutAndRefresh } from '@/lib/auth/session-sync';
import { clearOrderDraft } from '@/lib/store/order-draft';
import { ME_QUERY_KEY, fetchMe, type Me } from '@/lib/auth/me';
import { apiFetch, errorMessage } from '@/lib/http/api';
import { useUnreadNotifications } from '@/components/layouts/NotificationBell';
import { Button, IconButton } from '@/components/ui/button';
import { ConfirmDialog, Dialog } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { ListRow, SectionHeading } from '@/components/ui/surface';
import { SkyField } from '@/components/ui/sky-field';
import { ErrorState } from '@/components/ui/states';
import { SkeletonPage } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { PageHeader } from '@/components/ui/page-header';
import styles from './settings.module.css';

type Referral = { code?: string };

export default function SettingsPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const me = useQuery<Me>({ queryKey: ME_QUERY_KEY, queryFn: fetchMe, staleTime: 15_000 });
  const referral = useQuery<Referral>({
    queryKey: ['referral'],
    queryFn: () => apiFetch<Referral>('/api/referral'),
    staleTime: 60_000,
    enabled: me.isSuccess,
  });
  const unread = useUnreadNotifications(me.isSuccess);
  const [nameOpen, setNameOpen] = useState(false);
  const [name, setName] = useState('');
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const saveName = useMutation({
    mutationFn: (fullName: string) => apiFetch('/api/auth/profile', { method: 'PUT', json: { fullName } }),
    onSuccess: async () => {
      setNameOpen(false);
      toast.success('نام ذخیره شد');
      await qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const submitName = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2 || saveName.isPending) return;
    saveName.mutate(trimmed);
  };

  const logout = async () => {
    setLoggingOut(true);
    try {
      clearOrderDraft();
      await logoutAndRefresh(qc);
      router.replace('/dashboard');
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setLoggingOut(false);
      setLogoutOpen(false);
    }
  };

  if (me.isPending) {
    return (
      <>
        <PageHeader title="حساب کاربری" />
        <SkeletonPage />
      </>
    );
  }
  if (me.isError || !me.data) {
    return (
      <>
        <PageHeader title="حساب کاربری" />
        <ErrorState error={me.error} onRetry={() => void me.refetch()} />
      </>
    );
  }

  const user = me.data;
  const displayName = user.fullName || 'کاربر بارو';
  const unreadCount = unread.data ?? 0;

  return (
    <>
      <SkyField
        height={176}
        actions={<AdminPanelButton variant="pill" />}
      >
        <div className={styles.hero}>
          <ProfilePhotoButton
            className={styles.photo}
            hasPhoto={Boolean(user.hasAvatar || user.avatarUrl)}
            name={user.fullName || user.phone}
          />
          <div className={styles.heroText}>
            <h1 className={styles.heroName}>{displayName}</h1>
            <span className={styles.heroPhone}>{toPersianDigits(user.phone)}</span>
          </div>
          <IconButton
            label="ویرایش نام"
            variant="surface"
            onClick={() => {
              setName(user.fullName ?? '');
              setNameOpen(true);
            }}
          >
            <PencilIcon size={21} />
          </IconButton>
        </div>
      </SkyField>

      <div className={styles.body}>
        <div className={styles.list}>
          <ListRow
            icon={<BellIcon size={23} />}
            title="اعلان‌ها"
            subtitle={unreadCount > 0 ? `${toPersianDigits(unreadCount)} اعلان خوانده‌نشده` : undefined}
            href="/customer/notifications"
          />
          <ListRow icon={<SupportIcon size={23} />} title="پشتیبانی" subtitle="گفتگو با تیم بارو" href="/customer/support" />
          <ListRow
            icon={<GiftIcon size={23} />}
            title="دعوت از دوستان"
            subtitle={referral.data?.code ? `کد شما: ${toPersianDigits(referral.data.code)}` : undefined}
            href="#referral"
          />
          <ListRow
            icon={<LockIcon size={23} />}
            title="رمز ورود"
            subtitle={user.hasPassword ? 'تغییر رمز عبور' : 'ساختن رمز عبور'}
            onClick={() => setPasswordOpen(true)}
          />
          <ListRow
            icon={<PhoneIcon size={23} />}
            title="شماره موبایل"
            subtitle={toPersianDigits(user.phone)}
            href="/customer/settings/phone"
          />
          <ListRow icon={<FileIcon size={23} />} title="قوانین و شرایط" href="/customer/terms" />
        </div>

        <section className={styles.section} aria-labelledby="grp-device">
          <SectionHeading title="این دستگاه" />
          <div className={styles.plain}>
            <PushSettingRow />
          </div>
          <div className={styles.plain}>
            <InstallRow dismissible={false} />
          </div>
        </section>

        {referral.data?.code ? (
          <section className={styles.section} id="referral" aria-labelledby="grp-referral">
            <SectionHeading title="دعوت از دوستان" />
            <div className={styles.plain}>
              <ReferralCard />
            </div>
          </section>
        ) : null}

        <div className={styles.logout}>
          <ListRow
            icon={<LogoutIcon size={23} />}
            title="خروج از حساب"
            danger
            chevron={false}
            onClick={() => setLogoutOpen(true)}
          />
        </div>
      </div>

      <Dialog
        open={nameOpen}
        onClose={() => setNameOpen(false)}
        title="ویرایش نام"
        actions={
          <>
            <Button variant="ghost" onClick={() => setNameOpen(false)}>انصراف</Button>
            <Button
              type="submit"
              form="name-form"
              loading={saveName.isPending}
              disabled={name.trim().length < 2}
            >
              ذخیره نام
            </Button>
          </>
        }
      >
        <form id="name-form" onSubmit={submitName}>
          <Field label="نام و نام خانوادگی" hint="بین ۲ تا ۱۰۰ حرف">
            <Input autoFocus data-autofocus value={name} maxLength={100} autoComplete="name" onChange={(e) => setName(e.target.value)} />
          </Field>
        </form>
      </Dialog>

      <Dialog open={passwordOpen} onClose={() => setPasswordOpen(false)} title="رمز عبور">
        <PasswordCard
          hasPassword={Boolean(user.hasPassword)}
          onSaved={() => {
            setPasswordOpen(false);
            void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
          }}
        />
      </Dialog>

      <ConfirmDialog
        open={logoutOpen}
        onClose={() => setLogoutOpen(false)}
        onConfirm={() => void logout()}
        title="از حساب خارج شوید؟"
        description="اعلان‌های این دستگاه خاموش می‌شود و پیش‌نویس سفارشی که روی این دستگاه ذخیره شده، پاک می‌شود."
        confirmLabel="خروج از حساب"
        danger
        loading={loggingOut}
      />
    </>
  );
}
