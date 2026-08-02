'use client';import Link from'next/link';import{Logo}from'@/components/brand/Logo';import{useQuery}from'@tanstack/react-query';
function toPersian(n:number):string{return n.toLocaleString('fa-IR')}
export default function CourierDashboard(){
const{data:profile}=useQuery({queryKey:['auth-me'],queryFn:async()=>{const r=await fetch('/api/auth/me');return r.json()}});
const name=profile?.fullName||'پیک';
return(<>
<div className="hdr"><Logo size={32} className="logo-bg"/><span className="hdr-brand">بارو</span><span className="hdr-title">پیک · {name}</span><div className="hdr-bell"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#7A6E54" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3a6 6 0 0 1 6 6c0 4 2 6 2 6H4s2-2 2-6a6 6 0 0 1 6-6z"/><path d="M10 19a2 2 0 0 0 4 0"/></svg></div></div>
<div className="body">
<div className="avail-card"><div className="avail-icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#7A6E54" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.6" fill="#7A6E54" stroke="none"/></svg></div><div className="avail-info"><div className="avail-label">وضعیت فعالیت</div><div className="avail-state"><span className="dot"/>{' '}آفلاین</div></div><div className="toggle"/></div>

<div className="label first">خلاصه درآمد</div>
<div className="mini-stats"><div className="mini-stat"><div className="mini-stat-val accent">—</div><div className="mini-stat-label">امروز · ت</div></div><div className="mini-stat"><div className="mini-stat-val lg">—</div><div className="mini-stat-label">این هفته · ت</div></div><div className="mini-stat"><div className="mini-stat-val">—</div><div className="mini-stat-label">این ماه · ت</div></div></div>

<div className="section-hdr" style={{padding:'18px 0 6px'}}><div className="title">سفارش فعال</div></div>
<div className="hint-card" style={{margin:'0 0 14px'}}><span className="text-xs">سفارش فعالی ندارید. با مراجعه به سفارش‌های در دسترس، اولین سفارش را بپذیرید.</span></div>

<div className="section-hdr" style={{padding:'14px 0 8px'}}><div className="title">سفارش‌های در دسترس</div><Link href="/courier/orders"><span className="badge-mustard" style={{cursor:'pointer'}}>مشاهده</span></Link></div>
<div className="hint-card" style={{margin:'0 0 14px'}}><span className="text-xs">با فعال‌سازی وضعیت فعالیت، فهرست کامل سفارش‌های نزدیک به شما نمایش داده می‌شود.</span></div>

<div className="section-hdr" style={{padding:'8px 0 0'}}><div className="title">سفرهای اخیر</div><Link href="/courier/history" className="link">همه ›</Link></div>
<div className="hint-card" style={{margin:'0 0 14px'}}><span className="text-xs">سفری ثبت نشده است.</span></div>
</div>

<div className="tab-bar"><div className="tab active"><div className="tab-icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/></svg></div><span className="tab-label">سفارش‌ها</span></div><div className="tab"><div className="tab-icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="7" cy="10" r="1.2" fill="currentColor"/><line x1="11" y1="10" x2="17" y2="10"/></svg></div><span className="tab-label">سابقه</span></div><div className="tab"><div className="tab-icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8z"/><path d="M14 11h6v4h-6a2 2 0 0 1 0-4z"/></svg></div><span className="tab-label">درآمد</span></div><div className="tab"><div className="tab-icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 22 C4 16 8 14 12 14 C16 14 20 16 20 22"/></svg></div><span className="tab-label">پروفایل</span></div></div>
<style>{`
.hdr{display:flex;align-items:center;padding:8px 20px 12px;border-bottom:1px solid var(--cream-200);gap:8px}
.hdr-brand{font-size:1.05rem;font-weight:900;color:var(--accent-600);letter-spacing:-0.02em}
.hdr-title{font-size:1rem;font-weight:800;color:var(--ink-900);flex:1}
.logo-bg{width:32px;height:32px;border-radius:4px;flex-shrink:0}
.hdr-bell{width:26px;height:26px;color:var(--ink-700);position:relative;display:flex;align-items:center;justify-content:center}
.hdr-bell::after{content:'';position:absolute;top:0;right:0;width:8px;height:8px;background:var(--accent-600);border-radius:50%;border:1.5px solid var(--cream-50)}
.body{padding:20px}
.avail-card{display:flex;align-items:center;gap:12px;padding:12px 16px;background:var(--cream-100);border:1px solid var(--cream-200);border-radius:12px;margin-bottom:20px}
.avail-icon{width:40px;height:40px;border-radius:50%;background:var(--cream-200);display:flex;align-items:center;justify-content:center;flex-shrink:0}
.avail-info{flex:1}.avail-label{font-size:0.82rem;font-weight:700;color:var(--ink-900)}.avail-state{font-size:0.72rem;color:var(--ink-500);display:flex;align-items:center;gap:6px;margin-top:2px}.avail-state .dot{width:8px;height:8px;border-radius:50%;background:var(--cream-300);display:inline-block}
.label{font-size:0.72rem;font-weight:700;color:var(--ink-500);letter-spacing:0.08em;margin:16px 0 10px}.label.first{margin-top:0}
.mini-stats{display:flex;gap:8px;margin-bottom:20px}.mini-stat{flex:1;padding:14px 10px;background:var(--cream-100);border:1px solid var(--cream-200);border-radius:8px;text-align:center}.mini-stat-val{font-size:1.15rem;font-weight:800;color:var(--ink-900)}.mini-stat-val.accent{color:var(--accent-600)}.mini-stat-val.lg{font-size:1.05rem;font-weight:700}.mini-stat-label{font-size:0.62rem;color:var(--ink-500);font-weight:600;margin-top:3px}
.section-hdr{display:flex;align-items:center;justify-content:space-between}.section-hdr .title{font-size:0.85rem;font-weight:700;color:var(--ink-900)}.section-hdr .link{color:var(--accent-600);font-size:0.78rem;font-weight:600;text-decoration:none}
.card{background:var(--cream-100);border:1px solid var(--cream-200);border-radius:8px;padding:16px;margin-bottom:14px}.card.accent{border-color:var(--accent-600);background:rgba(200,134,46,0.04)}
.pb-id{font-size:0.95rem;font-weight:900;color:var(--accent-600);letter-spacing:0.04em}
.badge-mustard{display:inline-block;font-size:0.65rem;font-weight:700;padding:3px 10px;border-radius:6px;background:var(--accent-600);color:var(--cream-50)}
.text-xs{font-size:0.72rem;color:var(--ink-500)}
.text-mustard{color:var(--accent-600);font-weight:700}
.btn-sm-mustard{padding:8px 16px;background:var(--accent-600);color:var(--cream-50);border:none;border-radius:6px;font-family:'Vazirmatn',sans-serif;font-size:0.78rem;font-weight:700;cursor:pointer}
.order-icon{width:40px;height:40px;border-radius:8px;background:var(--cream-200);display:flex;align-items:center;justify-content:center;flex-shrink:0}
.hint-card{background:var(--cream-100);border:1px solid var(--cream-200);border-inline-start:3px solid var(--accent-500);padding:12px 14px;border-radius:8px;font-size:0.78rem;color:var(--ink-700);line-height:1.5}
.toggle{width:44px;height:24px;background:var(--cream-300);border-radius:999px;position:relative;cursor:pointer;flex-shrink:0}.toggle::after{content:'';position:absolute;top:2px;right:2px;width:20px;height:20px;background:var(--cream-50);border-radius:50%}
.tab-bar{position:sticky;bottom:0;left:0;right:0;height:64px;background:var(--cream-50);border-top:1px solid var(--cream-200);display:flex;z-index:10}.tab{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;cursor:pointer;position:relative}.tab-icon svg{width:22px;height:22px;stroke:var(--ink-300);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;fill:none}.tab-label{font-size:0.62rem;font-weight:600;color:var(--ink-300)}.tab.active .tab-icon svg{stroke:var(--accent-600)}.tab.active .tab-label{color:var(--accent-600)}.tab.active::before{content:'';position:absolute;top:0;left:30%;right:30%;height:3px;background:var(--accent-600)}
`}</style></>);
}
