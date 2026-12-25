'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@/lib/motion/navigation';
import { SkyField } from '@/components/ui/sky-field';
import { ListRow, Surface } from '@/components/ui/surface';
import { Avatar } from '@/components/ui/avatar';
import { SkeletonList } from '@/components/ui/skeleton';
import { PasswordCard } from '@/components/auth/PasswordCard';
import { ReferralCard } from '@/components/account/ReferralCard';
import { PushSettingRow } from '@/components/pwa/PushSettingRow';
import { logoutAndRefresh } from '@/lib/auth/session-sync';
import { toast } from '@/components/ui/toast';
import { persianDigits } from '@/lib/courier/jalali';
import { BankIcon, BellIcon, FileIcon, InfoIcon, LogoutIcon, PhoneIcon, SupportIcon } from '@/components/icons/v2';
import styles from './settings.module.css';

type Me = { phone?: string; fullName?: string; hasPassword?: boolean; hasAvatar?: boolean };

/** Shows the number in full only to its owner, masked in the middle. */
function maskPhone(phone?: string) {
  if (!phone) return '';
  return phone.length === 11 ? `${phone.slice(0, 4)}···${phone.slice(-4)}` : phone;
}

export default function CourierSettings() {
  const router = useRouter();
  const qc = useQueryClient();
  const me = useQuery<Me>({
    queryKey: ['auth-me'],
    queryFn: async () => {
      const res = await fetch('/api/auth/me');
      if (!res.ok) throw new Error('auth');
      return (await res.json()) as Me;
    },
  });

  const logout = async () => {
    try {
      await logoutAndRefresh(qc);
      router.replace('/courier-login');
    } catch {
      toast.error('خروج انجام نشد. دوباره تلاش کنید.');
    }
  };

  return (
    <>
      <SkyField
        barTitle="تنظیمات"
        backHref="/courier/profile"
        height={120}
        children={
          me.isPending ? null : (
            <div className={styles.who}>
              <Avatar name={me.data?.fullName || me.data?.phone || 'سفیر'} />
              <div className={styles.whoText}>
                <b>{me.data?.fullName || 'سفیر بارو'}</b>
                <span dir="ltr">{persianDigits(maskPhone(me.data?.phone))}</span>
              </div>
            </div>
          )
        }
      />
      <div className={`${styles.body} ui-stagger`}>
        {me.isPending ? <SkeletonList rows={3} /> : null}

        <Surface tone="white" title="حساب">
          <ul>
            <li><ListRow href="/courier/settings/bank" icon={<BankIcon size={23} />} title="اطلاعات بانکی" subtitle="کارت و شبا برای واریز درآمد" /></li>
            <li><ListRow href="/courier/settings/phone" icon={<PhoneIcon size={23} />} title="تغییر شماره موبایل" subtitle="با درخواست به پشتیبانی" /></li>
            <li><ListRow href="/courier/notifications" icon={<BellIcon size={23} />} title="اعلان‌ها" subtitle="پیام‌های بارو برای شما" /></li>
          </ul>
        </Surface>

        <Surface tone="white" title="اعلان روی این دستگاه" padded>
          <PushSettingRow />
        </Surface>

        <Surface tone="white" title="رمز عبور" padded>
          <PasswordCard hasPassword={Boolean(me.data?.hasPassword)} />
        </Surface>

        <ReferralCard audience="courier" />

        <Surface tone="white" title="بیشتر">
          <ul>
            <li><ListRow href="/courier/terms" icon={<FileIcon size={23} />} title="قوانین و شرایط سفیران" /></li>
            <li><ListRow href="/courier/about" icon={<InfoIcon size={23} />} title="درباره بارو" /></li>
            <li><ListRow href="/courier/support" icon={<SupportIcon size={23} />} title="پشتیبانی" subtitle="تیکت‌ها و پیام‌های شما" /></li>
          </ul>
        </Surface>

        <ul className={styles.logout}>
          <li>
            <ListRow danger icon={<LogoutIcon size={23} />} title="خروج از حساب" onClick={() => void logout()} />
          </li>
        </ul>
      </div>
    </>
  );
}
