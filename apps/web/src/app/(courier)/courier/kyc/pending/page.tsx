'use client';import{useRouter}from'next/navigation';
export default function KycPending(){const r=useRouter();return(<>
<div style={{display:'flex',alignItems:'center',padding:'8px 20px 12px',borderBottom:'1px solid var(--cream-200)',gap:8}}>
<button type="button" className="back" onClick={()=>r.back()} style={{fontSize:'1.8rem',fontWeight:600,color:'var(--accent-600)',cursor:'pointer',lineHeight:1,border:'none',background:'none',fontFamily:'Vazirmatn'}}>‹</button>
<span style={{fontSize:'1rem',fontWeight:800,color:'var(--ink-900)',flex:1}}>وضعیت احراز هویت</span></div>
<div style={{padding:20,textAlign:'center',paddingTop:14}}>
<div style={{width:88,height:88,borderRadius:'50%',background:'var(--accent-600)',display:'flex',alignItems:'center',justifyContent:'center',margin:'0 auto 12px',color:'var(--cream-50)'}}><svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#FDFCF8" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6 3h12"/><path d="M6 21h12"/><path d="M6 3c0 5 3 5 6 9 3-4 6-4 6-9"/><path d="M6 21c0 -5 3 -5 6 -9 3 4 6 4 6 9"/><path d="M11 16h2"/></svg></div>
<h2 style={{fontSize:'1.2rem',fontWeight:900,color:'var(--ink-900)',marginBottom:6}}>در حال بررسی</h2>
<p style={{fontSize:'.82rem',color:'var(--ink-700)',lineHeight:1.5,marginBottom:18}}>مدارک شما در حال بررسی است. این پروسه حداکثر ۴۸ ساعت طول می‌کشد.</p>
<div style={{background:'var(--cream-100)',border:'1px solid var(--cream-200)',borderRadius:8,padding:16,marginBottom:12,textAlign:'right'}}>
<div style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'6px 0',fontSize:'.85rem'}}><span style={{color:'var(--ink-500)',fontWeight:500}}>تاریخ ارسال</span><span style={{color:'var(--ink-900)',fontWeight:700}}>۲۶ تیر ۱۴۰۴</span></div>
<div style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'6px 0',fontSize:'.85rem'}}><span style={{color:'var(--ink-500)',fontWeight:500}}>وضعیت</span><span style={{display:'inline-block',padding:'3px 10px',borderRadius:6,fontSize:'.65rem',fontWeight:700,background:'var(--accent-600)',color:'var(--cream-50)'}}>در صف بررسی</span></div>
</div>
<div style={{background:'var(--cream-100)',border:'1px solid var(--accent-500)',borderInlineStart:'4px solid var(--accent-500)',borderRadius:8,padding:16,marginBottom:14,textAlign:'right'}}><p style={{fontSize:'.82rem',color:'var(--ink-700)',lineHeight:1.5}}>در صورت رد شدن، می‌توانید مدارک را مجدداً بارگذاری کنید. دسترسی به داشبورد تا پیش از تأیید نهایی قفل است.</p></div>
<button onClick={()=>r.push('/courier-login')} style={{width:'100%',padding:14,background:'var(--cream-50)',color:'var(--ink-900)',border:'1px solid var(--accent-600)',fontSize:'.9rem',fontWeight:700,borderRadius:8,cursor:'pointer',fontFamily:'Vazirmatn'}}>بازگشت</button>
</div></>);}
