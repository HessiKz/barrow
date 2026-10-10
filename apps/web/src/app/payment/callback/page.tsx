'use client';

import { Suspense } from 'react';
import { useSearchParams, useRouter } from '@/lib/motion/navigation';
import { useEffect, useState } from 'react';
import { verifyPaymentCallback } from '@/lib/payments/verify-callback';

function CallbackContent() {
  const params = useSearchParams();
  const router = useRouter();
  const [status, setStatus] = useState<'loading' | 'success' | 'failed' | 'cancelled'>('loading');
  const [refId, setRefId] = useState('');
  const [orderId, setOrderId] = useState('');
  const authority = params.get('Authority');
  const statusParam = params.get('Status');

  useEffect(() => {
    let cancelled = false;
    verifyPaymentCallback({
      authority,
      status: statusParam,
      verify: async (auth, st) => {
        const r = await fetch(`/api/payments/zarinpal/verify?Authority=${encodeURIComponent(auth)}&Status=${encodeURIComponent(st)}`);
        return r.json();
      },
    }).then((result) => {
      if (cancelled) return;
      setStatus(result.kind);
      if (result.refId) setRefId(result.refId);
      if (result.orderId) setOrderId(result.orderId);
    });
    return () => {
      cancelled = true;
    };
  }, [authority, statusParam]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-cream-50 p-4" style={{ fontFamily: 'Vazirmatn, sans-serif' }}>
      <div className="w-full max-w-sm rounded-xl border border-cream-200 bg-cream-100 p-6 text-center shadow-sm">
        {status === 'loading' && <p style={{ color: 'var(--ink-500)' }}>در حال بررسی پرداخت...</p>}
        {status === 'success' && <>
          <div style={{ width: 72, height: 72, borderRadius: '50%', background: 'var(--success)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#f8fcff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l4 4L19 7"/></svg>
          </div>
          <h2 style={{ fontSize: '1.2rem', fontWeight: 800, marginBottom: 8 }}>پرداخت موفق</h2>
          <p style={{ fontSize: '0.82rem', color: 'var(--ink-500)', marginBottom: 4 }}>کد پیگیری: <b style={{ color: 'var(--ink-900)' }}>{refId}</b></p>
          <button onClick={() => router.push(orderId ? `/order/track/${orderId}` : '/customer/wallet')} style={{ marginTop: 20, padding: '14px 28px', background: 'var(--accent-600)', color: 'var(--cream-50)', border: 'none', borderRadius: 8, fontSize: '0.9rem', fontWeight: 700, cursor: 'pointer' }}>{orderId ? 'بازگشت به سفارش' : 'بازگشت به کیف پول'}</button>
        </>}
        {status === 'cancelled' && <>
          <div style={{ width: 72, height: 72, borderRadius: '50%', background: 'var(--cream-300)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="var(--ink-500)" strokeWidth="2.5" strokeLinecap="round"><circle cx="12" cy="12" r="9"/><line x1="9" y1="12" x2="15" y2="12"/></svg>
          </div>
          <h2 style={{ fontSize: '1.2rem', fontWeight: 800, marginBottom: 8 }}>پرداخت لغو شد</h2>
          <p style={{ fontSize: '0.82rem', color: 'var(--ink-500)' }}>پرداخت توسط شما لغو شده است.</p>
          <button onClick={() => router.push('/order')} style={{ marginTop: 20, padding: '14px 28px', background: 'var(--accent-600)', color: 'var(--cream-50)', border: 'none', borderRadius: 8, fontSize: '0.9rem', fontWeight: 700, cursor: 'pointer' }}>بازگشت</button>
        </>}
        {status === 'failed' && <>
          <div style={{ width: 72, height: 72, borderRadius: '50%', background: 'var(--danger)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#f8fcff" strokeWidth="2.5" strokeLinecap="round"><circle cx="12" cy="12" r="9"/><line x1="8" y1="8" x2="16" y2="16"/><line x1="8" y1="16" x2="16" y2="8"/></svg>
          </div>
          <h2 style={{ fontSize: '1.2rem', fontWeight: 800, marginBottom: 8 }}>پرداخت ناموفق</h2>
          <p style={{ fontSize: '0.82rem', color: 'var(--ink-500)' }}>خطا در پردازش پرداخت. لطفاً مجدداً تلاش کنید.</p>
          <button onClick={() => router.back()} style={{ marginTop: 20, padding: '14px 28px', background: 'var(--accent-600)', color: 'var(--cream-50)', border: 'none', borderRadius: 8, fontSize: '0.9rem', fontWeight: 700, cursor: 'pointer' }}>تلاش مجدد</button>
        </>}
      </div>
    </div>
  );
}

export default function PaymentCallbackPage() {
  return <Suspense><CallbackContent /></Suspense>;
}
