'use client';import{useRouter}from'next/navigation';
export default function KycRejected(){const r=useRouter();return(<>
<div style={{display:'flex',alignItems:'center',padding:'8px 20px 12px',borderBottom:'1px solid var(--cream-200)',gap:8}}>
<button type="button" className="back" onClick={()=>r.back()} style={{fontSize:'1.8rem',fontWeight:600,color:'var(--accent-600)',cursor:'pointer',lineHeight:1,border:'none',background:'none',fontFamily:'Vazirmatn'}}>‹</button>
<span style={{fontSize:'1rem',fontWeight:800,color:'var(--ink-900)',flex:1}}>وضعیت احراز هویت</span></div>
<div style={{padding:20,textAlign:'center',paddingTop:14}}>
<div style={{width:88,height:88,borderRadius:'50%',background:'var(--danger)',display:'flex',alignItems:'center',justifyContent:'center',margin:'0 auto 12px',color:'var(--cream-50)'}}><svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#FDFCF8"><circle cx="12" cy="12" r="9" strokeWidth="1.6"/><line x1="6" y1="6" x2="18" y2="18" strokeWidth="2.4" strokeLinecap="round"/></svg></div>
<span style={{display:'inline-block',padding:'3px 12px',borderRadius:999,fontSize:'.7rem',fontWeight:700,background:'rgba(160,69,69,0.15)',color:'var(--danger)',marginBottom:10}}>رد شد</span>
<h2 style={{fontSize:'1.2rem',fontWeight:900,color:'var(--ink-900)',marginBottom:6}}>مدارک شما رد شد</h2>
<p style={{fontSize:'.82rem',color:'var(--ink-700)',lineHeight:1.5,marginBottom:18}}>به دلیل زیر درخواست شما لغو شد:</p>
<div style={{background:'var(--cream-100)',border:'1px solid var(--danger)',borderInlineStart:'4px solid var(--danger)',borderRadius:8,padding:16,marginBottom:14,textAlign:'right'}}>
<div style={{fontWeight:800,color:'var(--danger)',marginBottom:6,fontSize:'.78rem',letterSpacing:'.06em'}}>علت رد شدن</div>
<p style={{fontSize:'.82rem',color:'var(--ink-700)',lineHeight:1.5}}>دلیل: تصویر کارت ملی ناخوانا است. لطفاً تصویر جدید با کیفیت بالاتر و نور کافی بارگذاری کنید.</p></div>
<button onClick={()=>r.push('/courier/register/documents')} style={{width:'100%',padding:16,background:'var(--accent-600)',color:'var(--cream-50)',fontFamily:'Vazirmatn',fontSize:'.95rem',fontWeight:700,border:'none',borderRadius:8,cursor:'pointer'}}>بارگذاری مجدد مدارک ←</button>
<p style={{fontSize:'.72rem',color:'var(--ink-500)',textAlign:'center',marginTop:12}}>پس از بارگذاری مجدد، درخواست شما دوباره بررسی می‌شود.</p></div></>);}
