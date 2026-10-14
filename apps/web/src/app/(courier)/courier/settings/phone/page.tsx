'use client';

import { AppHeader } from '@/components/snapp/AppHeader';
import { PhoneChangeForm } from '@/components/account/PhoneChangeForm';
import { useRouter } from '@/lib/motion/navigation';

export default function CourierPhoneChange() {
  const router = useRouter();
  return (
    <>
      <AppHeader title="تغییر شماره موبایل" brand={false} backHref="/courier/settings" />
      <div className="bx-page">
        <div className="bx-panel">
          <PhoneChangeForm onDone={(id) => router.push(`/courier/support/${id}`)} />
        </div>
      </div>
    </>
  );
}
