'use client';

import { EnamadSeal } from '@/components/brand/EnamadSeal';

export default function CourierTerms(){return(<>
<div style={{display:'flex',alignItems:'center',padding:'8px 20px 12px',borderBottom:'1px solid var(--cream-200)',gap:8}}>
<button type="button" className="back" onClick={()=>window.history.back()} style={{fontSize:'1.8rem',fontWeight:600,color:'var(--accent-600)',cursor:'pointer',lineHeight:1,border:'none',background:'none',fontFamily:'Vazirmatn'}}>‹</button>
<span style={{fontSize:'1rem',fontWeight:800,color:'var(--ink-900)',flex:1}}>قوانین و شرایط سفیران</span></div>
<div style={{padding:20}}>
<div style={{textAlign:'center',marginBottom:14}}><span style={{display:'inline-block',padding:'3px 10px',background:'var(--accent-600)',color:'var(--cream-50)',fontSize:'.72rem',fontWeight:700,borderRadius:4,letterSpacing:'.06em'}}>نسخه ۲.۰</span><h2 style={{fontSize:'1.05rem',fontWeight:800,color:'var(--ink-900)',marginTop:8}}>قوانین و شرایط سفیران بارو</h2><div style={{fontSize:'.72rem',color:'var(--ink-500)',marginTop:4}}>تاریخ انتشار: تیر ۱۴۰۴</div></div>
<div style={{background:'var(--cream-100)',border:'1px solid var(--cream-200)',borderRadius:8,padding:16,lineHeight:1.7,overflowY:'auto',marginBottom:14}}>
{[['۱. امتیازدهی','هر سفارش پس از تحویل، توسط فرستنده از روی ۱ تا ۵ امتیاز داده می‌شود.'],
['۲. زمان پرداخت','درآمد سفیر پس از تأیید تحویل بار، حداکثر ۴۸ ساعت کاری بعد به حساب بانکی ثبت‌شده واریز می‌شود.'],
['۳. کارمزد پلتفرم','کارمزد پلتفرم معادل ۳٪ از کرایه نهایی سفارش است و قبل از واریز کسر می‌شود.']].map((s,i)=>(<p key={i} style={{fontSize:'.72rem',color:'var(--ink-500)',marginBottom:10,lineHeight:1.7}}><b>{s[0]}</b><br/>{s[1]}</p>))}
</div>
<EnamadSeal />
<p style={{fontSize:'.72rem',color:'var(--ink-500)',textAlign:'center',marginBottom:14}}>برای ادامه فعالیت به‌عنوان سفیر بارو، لازم است نسخه جدید قوانین را بپذیرید.</p>
<button style={{width:'100%',padding:16,background:'var(--accent-600)',color:'var(--cream-50)',fontFamily:'Vazirmatn',fontSize:'.95rem',fontWeight:700,border:'none',borderRadius:8,cursor:'pointer',marginBottom:8}}>می‌پذیرم و ادامه می‌دهم ←</button>
<button style={{width:'100%',padding:14,background:'var(--cream-50)',color:'var(--danger)',border:'1px solid var(--danger)',fontSize:'.9rem',fontWeight:700,borderRadius:8,cursor:'pointer',fontFamily:'Vazirmatn'}}>رد می‌کنم</button>
<p style={{fontSize:'.72rem',color:'var(--danger)',textAlign:'center',marginTop:10}}>در صورت رد، حساب سفیر شما غیرفعال خواهد شد.</p>
</div></>);}
