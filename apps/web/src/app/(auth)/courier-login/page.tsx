'use client';
import { useRouter } from 'next/navigation';
import { useState, useRef, type ClipboardEvent, type KeyboardEvent } from 'react';
import { toPersianDigits } from '@barrow/types';
import { Logo } from '@/components/brand/Logo';

type Step = 'phone' | 'otp';
const DIGITS = 6;

export default function CourierLoginPage() {
  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const router = useRouter();

  const handlePhoneSubmit = async () => {
    if (!/^09\d{9}$/.test(phone)) { setError('شماره موبایل معتبر نیست'); return; }
    setError(''); setLoading(true);
    try {
      const res = await fetch('/api/otp/request', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({phone, purpose:'registration'}) });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? 'خطا'); return; }
      setStep('otp');
    } catch { setError('ارتباط با سرور برقرار نشد'); }
    finally { setLoading(false); }
  };

  const handleOtpSubmit = async () => {
    if (code.length < DIGITS) return;
    setError(''); setLoading(true);
    try {
      const res = await fetch('/api/otp/verify', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({phone, code, purpose:'registration', role:'courier'}) });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? 'کد نادرست'); return; }
      router.push('/courier');
    } catch { setError('ارتباط با سرور برقرار نشد'); }
    finally { setLoading(false); }
  };

  const getCode = () => inputRefs.current.map(el => el?.value ?? '').join('');
  const handleDigit = (i: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const d = e.target.value.replace(/[^0-9]/g,'');
    if (!d) return;
    inputRefs.current[i]!.value = d[d.length - 1];
    if (i < DIGITS - 1) inputRefs.current[i + 1]?.focus();
    setCode(getCode());
  };
  const handleOtpKey = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (inputRefs.current[i]?.value) { inputRefs.current[i]!.value = ''; setCode(getCode()); }
      else if (i > 0) inputRefs.current[i - 1]?.focus();
    }
  };
  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const data = e.clipboardData.getData('text').replace(/[^0-9]/g,'').split('').slice(0, DIGITS);
    data.forEach((v, j) => { if (inputRefs.current[j]) inputRefs.current[j]!.value = v; });
    const next = data.length < DIGITS ? data.length : DIGITS - 1;
    inputRefs.current[next]?.focus();
    setCode(getCode());
  };

  return (
    <div style={{ padding: '40px 20px 20px', textAlign: 'center' }}>
      {error && <div className="error-banner">{error}</div>}
      {step === 'phone' && (
        <>
          <div style={{margin:'0 auto 12px',display:'flex',justifyContent:'center'}}><Logo size={56}/></div>
          <div style={{fontSize:'1.5rem',fontWeight:900,color:'var(--accent-600)'}}>بارو</div>
          <div style={{fontSize:'0.72rem',color:'var(--ink-500)'}}>پلتفرم پیکان باربری</div>
          <h2 style={{fontSize:'1.15rem',fontWeight:800,margin:'24px 0 6px'}}>ورود به پیکان بارو</h2>
          <p style={{fontSize:'0.82rem',color:'var(--ink-700)',marginBottom:24,lineHeight:1.5}}>برای ادامه شماره موبایل خود را وارد کنید</p>
          <div className="label" style={{textAlign:'right',marginBottom:10}}>شماره موبایل</div>
          <input className="input" type="tel" placeholder="۰۹۱۲۳۴۵۶۷۸۹" value={toPersianDigits(phone)} onChange={e => setPhone(e.target.value.replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d).toString()).replace(/[^0-9]/g,'').slice(0,11))} style={{direction:'ltr',textAlign:'left'}}/>
          <button className="btn-primary" style={{marginTop:22}} onClick={handlePhoneSubmit} disabled={loading}>ارسال کد ←</button>
          <div style={{marginTop:24}}><button className="btn-link" onClick={()=>router.push('/login')}>ورود به عنوان مشتری ›</button></div>
          <div style={{marginTop:14,fontSize:'0.72rem',color:'var(--ink-500)'}}>با ورود شما قوانین و شرایط پیکان بارو را می‌پذیرید</div>
        </>
      )}
      {step === 'otp' && (
        <>
          <div style={{margin:'0 auto 18px',display:'flex',justifyContent:'center'}}><Logo size={44}/></div>
          <h2 style={{fontSize:'1.15rem',fontWeight:800,marginBottom:6}}>تأیید شماره موبایل</h2>
          <p style={{fontSize:'0.82rem',color:'var(--ink-700)',marginBottom:18,lineHeight:1.5}}>کد ارسال‌شده به <b style={{fontWeight:800,direction:'ltr',unicodeBidi:'embed'}}>{phone.slice(0,4)}...{phone.slice(7)}</b> را وارد کنید</p>
          <div className="otp-row" dir="ltr" style={{display:'flex',gap:8,justifyContent:'center',margin:'20px 0'}}>
            {Array.from({length:DIGITS}).map((_,i) => (
              <input key={i} ref={el=>{inputRefs.current[i]=el}} type="tel" inputMode="numeric" maxLength={1}
                className={`otp-box ${getCode()[i]?'filled':''}`}
                onChange={e=>handleDigit(i,e)} onKeyDown={e=>handleOtpKey(i,e)} onFocus={e=>e.target.select()}
                onPaste={handlePaste}
                style={{width:42,height:56,border:'1.5px solid '+(getCode()[i]?'var(--accent-600)':'var(--cream-300)'),borderRadius:8,background:'var(--cream-50)',fontSize:'1.4rem',fontWeight:800,color:'var(--ink-900)',textAlign:'center',outline:'none'}}/>
            ))}
          </div>
          <div style={{fontSize:'0.72rem',color:'var(--ink-500)',marginBottom:18}}>ارسال مجدد کد تا <b style={{fontWeight:700}}>۰۲:۰۰</b></div>
          <button className="btn-primary" onClick={handleOtpSubmit} disabled={code.length<DIGITS||loading}>تأیید و ادامه ←</button>
          <p style={{marginTop:14,fontSize:'0.72rem',color:'var(--ink-500)'}}>کد مجموعه اعداد ۶ رقمی است</p>
        </>
      )}
      {loading && <p style={{marginTop:12,fontSize:'0.82rem',color:'var(--ink-500)'}}>در حال پردازش...</p>}
      <style>{`
        .label{font-size:.72rem;font-weight:700;color:var(--ink-500);letter-spacing:.08em}
        .input{width:100%;padding:14px 16px;background:var(--cream-100);border:1px solid var(--cream-300);border-radius:8px;font-family:'Vazirmatn',sans-serif;font-size:.95rem;font-weight:500;color:var(--ink-900);outline:none}
        .btn-primary{width:100%;padding:16px;background:var(--accent-600);color:var(--cream-50);font-family:'Vazirmatn',sans-serif;font-size:.95rem;font-weight:700;border:none;border-radius:8px;cursor:pointer}
        .btn-primary:disabled{background:var(--cream-300);color:var(--ink-500);cursor:not-allowed}
        .btn-link{background:none;border:none;color:var(--accent-600);font-size:.85rem;font-weight:600;cursor:pointer;font-family:'Vazirmatn',sans-serif}
        .error-banner{margin-bottom:12px;padding:10px 16px;border-radius:8px;background:rgba(160,69,69,0.1);color:var(--danger);font-size:.82rem;font-weight:600}
      `}</style>
    </div>
  );
}
