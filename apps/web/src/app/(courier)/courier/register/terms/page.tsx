'use client';

import { useRouter } from '@/lib/motion/navigation';
import { useEffect, useState } from 'react';
import {
  CourierRegisterStepper,
  courierRegShellCss,
} from '@/components/courier/CourierRegisterShell';
import { EnamadSeal } from '@/components/brand/EnamadSeal';
import { clearCourierKycDraft, loadCourierKycDraft } from '@/lib/courier/kyc-draft';

type TermsPayload = {
  id: string;
  version: string;
  content: string;
};

const FALLBACK_TERMS = `۱. حریم خصوصی
سفیر موظف به رعایت کامل حریم خصوصی فرستندگان است و نباید مشخصات تماس را با هیچ‌کس به اشتراک بگذارد.

۲. اندازه‌گیری وزن
وزن باید با دقت اندازه‌گیری شود. در صورت اختلاف بیش از ۲ کیلوگرم با وزن اعلامی، باید قبل از حرکت اعلام شود و فرستنده قیمت جدید را تأیید کند.

۳. زمان پاسخ
سفیر ۳۰ دقیقه فرصت دارد پس از پذیرش سفارش به مبدأ برسد. در غیر این صورت جریمه اعمال می‌شود.

۴. پرداخت
درآمد سفیر پس از تأیید تحویل، حداکثر ۴۸ ساعت بعد واریز می‌شود. کارمزد پلتفرم ۳٪ از کرایه است.

۵. مدارک و هویت
سفیر متعهد است مدارک هویتی ارسالی معتبر و متعلق به شخص خودش باشد. ارائه مدارک جعلی منجر به مسدودسازی دائمی حساب می‌شود.

۶. ایمنی مرسوله
حفظ سلامت مرسوله تا لحظه تحویل بر عهده سفیر است. در صورت خسارت ناشی از سهل‌انگاری، مسئولیت جبران متوجه سفیر خواهد بود.`;

export default function CourierTerms() {
  const router = useRouter();
  const [accept, setAccept] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [terms, setTerms] = useState<TermsPayload | null>(null);

  useEffect(() => {
    const draft = loadCourierKycDraft();
    if (!draft?.fullName) {
      router.replace('/courier/register/documents');
      return;
    }
    void (async () => {
      try {
        const res = await fetch('/api/terms?role=courier');
        if (res.ok) {
          const data = await res.json();
          if (data?.id) setTerms(data);
        }
      } catch {
        /* fallback copy below */
      }
    })();
  }, [router]);

  const finish = async () => {
    if (!accept || loading) return;
    setLoading(true);
    setError('');
    const draft = loadCourierKycDraft();
    if (!draft?.birthDate) {
      setError('اطلاعات پایه ناقص است؛ لطفاً از ابتدا شروع کنید');
      setLoading(false);
      return;
    }
    try {
      const res = await fetch('/api/courier/kyc/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          termsVersionId: terms?.id ?? '',
          birthDate: draft.birthDate,
          guardian: draft.guardian
            ? {
                guardianFullName: draft.guardian.guardianFullName,
                guardianNationalId: draft.guardian.guardianNationalId ?? undefined,
                guardianMobile: draft.guardian.guardianMobile,
                otpVerified: draft.guardian.otpVerified,
                letterUrl: draft.guardian.letterUrl ?? undefined,
              }
            : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'ثبت نهایی ناموفق بود');
        return;
      }
      clearCourierKycDraft();
      router.push('/courier/kyc/pending');
    } catch {
      setError('ارتباط با سرور برقرار نشد');
    } finally {
      setLoading(false);
    }
  };

  const content = terms?.content?.trim() || FALLBACK_TERMS;

  return (
    <main className="bx-creg" dir="rtl">
      <header className="bx-creg-top">
        <button type="button" className="bx-creg-back" onClick={() => router.push('/courier/register/documents')} aria-label="بازگشت">
          ‹
        </button>
        <span>قوانین و شرایط سفیران</span>
        <span style={{ width: 36 }} />
      </header>

      <div className="bx-creg-body">
        <span className="bx-creg-kicker">گام ۳ از ۳ · پذیرش قوانین</span>
        <CourierRegisterStepper current={3} />

        <h1 className="bx-creg-title">ضوابط و قوانین سفیران بارو</h1>
        <p className="bx-creg-lead">
          برای فعال‌سازی حساب سفیر، مطالعه و پذیرش نسخهٔ منتشرشده قوانین الزامی است
          {terms?.version ? ` (نسخه ${terms.version})` : ''}.
        </p>

        {error ? <div className="bx-auth-error">{error}</div> : null}

        <div className="bx-terms-scroll">
          {content.split(/\n\n+/).map((block, i) => (
            <p key={i}>{block}</p>
          ))}
        </div>

        <EnamadSeal />

        <label className="bx-reg-check">
          <input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} />
          <span>ضوابط و قوانین سفیران بارو را به‌طور کامل خوانده‌ام و می‌پذیرم.</span>
        </label>

        <button type="button" className="bx-auth-cta" disabled={!accept || loading} onClick={finish}>
          {loading ? 'در حال ثبت‌نام نهایی…' : 'ثبت‌نام نهایی ←'}
        </button>
        <p className="bx-creg-hint" style={{ textAlign: 'center' }}>
          پس از تأیید مدیریت، می‌توانید سفارش‌ها را بپذیرید.
        </p>
      </div>

      <style>{`
        ${courierRegShellCss}
        .bx-terms-scroll {
          padding: 16px;
          border-radius: 16px;
          background: var(--cream-100);
          border: 1px solid var(--cream-200);
          max-height: 280px;
          overflow: auto;
          margin-bottom: 8px;
          box-shadow: inset 0 1px 0 rgba(255,255,255,0.5);
        }
        .bx-terms-scroll p {
          margin: 0 0 12px;
          font-size: 0.78rem;
          color: var(--ink-500);
          line-height: 1.75;
          white-space: pre-line;
        }
        .bx-terms-scroll p:last-child { margin-bottom: 0; }
        .bx-reg-check {
          display: flex;
          gap: 10px;
          align-items: flex-start;
          margin: 16px 0 12px;
          cursor: pointer;
          font-size: 0.84rem;
          font-weight: 700;
          color: var(--ink-700);
          line-height: 1.5;
        }
        .bx-reg-check input {
          width: 18px;
          height: 18px;
          margin-top: 2px;
          accent-color: var(--accent-600);
          flex-shrink: 0;
        }
      `}</style>
    </main>
  );
}
