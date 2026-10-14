'use client';

import { useQuery, useMutation } from '@tanstack/react-query';
import { EnamadSeal } from '@/components/brand/EnamadSeal';

export default function TermsPage() {
  const { data: terms } = useQuery({
    queryKey: ['terms'],
    queryFn: async () => (await fetch('/api/terms?role=customer')).json(),
  });

  const accept = useMutation({
    mutationFn: async () => {
      await fetch('/api/terms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ versionId: terms?.id }) });
    },
  });

  return (
    <>
      <div className="hdr"><button className="back" type="button" onClick={() => window.history.back()}>‹</button><span className="hdr-title">قوانین و شرایط</span></div>
      <div className="px-5 py-4">
        <h2 style={{ fontSize: '1.05rem', fontWeight: 800, marginBottom: 6 }}>قوانین و شرایط فرستندگان بارو</h2>
        <div className="text-xs" style={{ marginBottom: 14 }}>نسخه ۲.۰ · تیر ۱۴۰۴</div>
        <div className="card" style={{ height: 240, overflowY: 'auto', marginBottom: 14 }}>
          <p className="terms-text"><b>۱. مقدمه</b><br/>استفاده از خدمات بارو به معنی پذیرش کامل این قوانین است. بارو یک پلتفرم برخط برای باربری پیاده است و خود را مقابل بار فیزیکی مسئول نمی‌داند.</p>
          <p className="terms-text"><b>۲. قیمت‌گذاری</b><br/>قیمت نهایی بر پایه وزن اعلامی و مسافت پیاده محاسبه می‌شود. در صورت اختلاف وزن، فرستنده باید قیمت اصلاح‌شده را تأیید کند؛ در غیر این صورت سفارش لغو می‌شود.</p>
          <p className="terms-text"><b>۳. پرداخت</b><br/>پرداخت می‌تواند آنلاین (درگاه زرین‌پال) یا نقدی در محل باشد. در پرداخت نقدی، سفیر در زمان تحویل وجه را دریافت می‌کند و رکورد پرداخت نزد مدیریت ثبت می‌شود.</p>
          <p className="terms-text"><b>۴. اختلافات</b><br/>در صورت بروز هرگونه اختلاف، فرستنده می‌تواند تیکت پشتیبانی ثبت کند. تیم پشتیبانی حداکثر ظرف ۴۸ ساعت پاسخ خواهد داد.</p>
        </div>
        <EnamadSeal />
        <p className="text-xs text-center" style={{ marginBottom: 14 }}>برای استفاده از خدمات بارو لازم است قوانین را بپذیرید.</p>
        <div className="flex gap-2">
          <button className="btn-primary" type="button" disabled={accept.isPending || !terms?.id} onClick={() => accept.mutate()}>می‌پذیرم</button>
          <button className="btn-outline danger" type="button" onClick={() => window.history.back()}>الان نه</button>
        </div>
      </div>
      <style>{`
        .hdr { display: flex; align-items: center; padding: 8px 20px 12px; border-bottom: 1px solid var(--cream-200); gap: 8px; }
        .back { font-size: 1.8rem; font-weight: 600; color: var(--accent-600); cursor: pointer; line-height: 1; }
        .hdr-title { font-size: 1rem; font-weight: 800; color: var(--ink-900); flex: 1; }
        .text-xs { font-size: 0.72rem; color: var(--ink-500); }
        .card { background: var(--cream-100); border: 1px solid var(--cream-200); border-radius: 8px; padding: 16px; }
        .terms-text { font-size: 0.82rem; color: var(--ink-700); line-height: 1.7; margin-bottom: 10px; }
        .btn-primary { flex: 1; padding: 16px; background: var(--accent-600); color: var(--cream-50); font-size: 0.95rem; font-weight: 700; border: none; border-radius: 8px; cursor: pointer; font-family: 'Vazirmatn', sans-serif; }
        .btn-outline { flex: 1; padding: 14px; background: var(--cream-50); color: var(--ink-900); border: 1px solid var(--accent-600); font-size: 0.9rem; font-weight: 700; border-radius: 8px; cursor: pointer; font-family: 'Vazirmatn', sans-serif; }
        .btn-outline.danger { border-color: var(--danger); color: var(--danger); }
      `}</style>
    </>
  );
}
