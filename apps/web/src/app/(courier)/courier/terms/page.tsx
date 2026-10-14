'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { AppHeader } from '@/components/snapp/AppHeader';
import { EnamadSeal } from '@/components/brand/EnamadSeal';
import { useRouter } from '@/lib/motion/navigation';

export default function CourierTerms() {
  const router = useRouter();
  const { data: terms } = useQuery({
    queryKey: ['terms', 'courier'],
    queryFn: async () => (await fetch('/api/terms?role=courier')).json(),
  });
  const accept = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/terms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ versionId: terms?.id }),
      });
      if (!res.ok) throw new Error('ثبت پذیرش ناموفق بود');
    },
    onSuccess: () => router.replace('/courier'),
  });

  return (
    <>
      <AppHeader title="قوانین و شرایط سفیران" brand={false} backHref="/courier/settings" />
      <div className="bx-page">
        <div className="bx-panel" style={{ marginBottom: 14, lineHeight: 1.7 }}>
          {terms?.content ? (
            <div style={{ whiteSpace: 'pre-wrap' }}>{terms.content}</div>
          ) : (
            <>
              <p><b>۱. امتیازدهی</b><br />هر سفارش پس از تحویل، توسط فرستنده از ۱ تا ۵ امتیاز داده می‌شود.</p>
              <p><b>۲. زمان پرداخت</b><br />درآمد سفیر پس از تأیید تحویل، با درخواست تسویه به شماره کارت و شبای ثبت‌شده واریز می‌شود.</p>
              <p><b>۳. کارمزد پلتفرم</b><br />کارمزد پلتفرم از کرایه نهایی کسر می‌شود و سهم سفیر به کیف پول واریز می‌گردد.</p>
            </>
          )}
        </div>
        <EnamadSeal />
        {accept.isError ? <p className="bx-row-sub" style={{ color: 'var(--danger)' }}>{(accept.error as Error).message}</p> : null}
        <button type="button" className="bx-btn" style={{ width: '100%', marginTop: 12 }} disabled={accept.isPending || !terms?.id} onClick={() => accept.mutate()}>
          {accept.isPending ? 'در حال ثبت…' : 'می‌پذیرم و ادامه می‌دهم'}
        </button>
        <button type="button" className="bx-btn bx-btn-ghost" style={{ width: '100%', marginTop: 8 }} onClick={() => router.back()}>
          الان نه
        </button>
      </div>
    </>
  );
}
