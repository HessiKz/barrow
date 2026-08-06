export default function AdminDashboard(){
return(<>
<div className="section-divider"><div className="num">۱</div><div className="name">داشبورد</div><div className="desc">خلاصه وضعیت امروز</div></div>
<div className="kpi-row"><div className="kpi-card"><div className="kpi-label">سفارش‌های امروز</div><div className="kpi-value accent">۲۴</div><div className="kpi-trend up">↑ ۱۲٪</div></div><div className="kpi-card"><div className="kpi-label">درآمد امروز</div><div className="kpi-value">۱,۴۲۰,۰۰۰</div><div className="kpi-trend up">↑ ۸٪</div></div><div className="kpi-card"><div className="kpi-label">پیک‌های فعال</div><div className="kpi-value success">۱۸</div><div className="kpi-trend">از ۲۵</div></div><div className="kpi-card"><div className="kpi-label">مشتریان جدید</div><div className="kpi-value">۷</div><div className="kpi-trend down">↓ ۳٪</div></div></div>

<div className="grid-2">
<div className="card"><div className="card-title">درآمد هفتگی</div><div className="bar-chart">
{[{l:'ش',v:45},{l:'ی',v:62},{l:'د',v:30},{l:'س',v:85},{l:'چ',v:100},{l:'پ',v:55},{l:'ج',v:40}].map((d,i)=>(<div key={i} className="bar-col"><div className="bar-val">{d.v}٪</div><div className="bar-wrap"><div className="bar" style={{height:d.v+'%'}}/></div><div className="bar-label">{d.l}</div></div>))}
</div></div>
<div className="card"><div className="card-title">توزیع سفارش‌ها</div><div className="donut-wrap"><div className="donut"/><div style={{flex:1}}><div style={{display:'flex',alignItems:'center',gap:8,marginBottom:8}}><span style={{width:10,height:10,borderRadius:'50%',background:'var(--accent-600)',display:'inline-block'}}/> <span style={{fontSize:'0.82rem',color:'var(--ink-900)'}}>گاری ۴۵٪</span></div><div style={{display:'flex',alignItems:'center',gap:8,marginBottom:8}}><span style={{width:10,height:10,borderRadius:'50%',background:'var(--accent-400)',display:'inline-block'}}/> <span style={{fontSize:'0.82rem',color:'var(--ink-900)'}}>دوچرخ ۳۵٪</span></div><div style={{display:'flex',alignItems:'center',gap:8}}><span style={{width:10,height:10,borderRadius:'50%',background:'var(--cream-400)',display:'inline-block'}}/> <span style={{fontSize:'0.82rem',color:'var(--ink-900)'}}>پیاده ۲۰٪</span></div></div></div></div>
</div>

<div className="grid-2">
<div className="card"><div className="card-title">سفارش‌های اخیر</div>
<table className="table"><thead><tr><th>شماره</th><th>مشتری</th><th>نوع</th><th>مبلغ</th><th>وضعیت</th></tr></thead><tbody>
{['PB-1024','PB-1023','PB-1022','PB-1021'].map((o,i)=>(
<tr key={o}><td className="num">{o}</td><td>علی رضایی</td><td>{['گاری','دوچرخ','پیاده','گاری'][i]}</td><td className="num">{[50000,25000,38000,45000][i].toLocaleString()}</td><td><span className="badge mustard">در جریان</span></td></tr>
))}
</tbody></table></div>

<div className="card"><div className="card-title">فعالیت‌های اخیر</div>
{[{t:'سفارش جدید PB-۱۰۲۴ توسط علی رضایی ثبت شد',m:'۲ دقیقه پیش'},{t:'پیک محمد کریمی سفارش PB-۱۰۲۳ را تحویل داد',m:'۱۲ دقیقه پیش'},{t:'مشتری جدید با شماره ۰۹۱۲... ثبت‌نام کرد',m:'۱ ساعت پیش'},{t:'درخواست احراز هویت از سارا احمدی',m:'۲ ساعت پیش'},{t:'پرداخت سفارش PB-۱۰۲۰ تأیید شد',m:'۳ ساعت پیش'}].map((a,i)=>(
<div key={i} className="activity-item"><div className="activity-dot"/><div className="activity-body"><div className="activity-text">{a.t}</div><div className="activity-meta">{a.m}</div></div></div>
))}
</div></div>
<style>{`
.section-divider{display:flex;align-items:center;gap:12px;margin-bottom:24px}.section-divider .num{width:40px;height:40px;background:var(--accent-600);color:var(--cream-50);border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:1.1rem;font-weight:800;font-variant-numeric:tabular-nums}.section-divider .name{font-size:1.4rem;font-weight:800;color:var(--ink-900)}.section-divider .desc{font-size:.82rem;color:var(--ink-500);margin-right:8px}
.kpi-row{display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-bottom:24px}.kpi-card{background:var(--cream-50);border:1px solid var(--cream-300);border-radius:8px;padding:20px}.kpi-label{font-size:.72rem;font-weight:600;color:var(--ink-500);letter-spacing:.05em;margin-bottom:8px}.kpi-value{font-size:1.8rem;font-weight:900;color:var(--ink-900);font-variant-numeric:tabular-nums;letter-spacing:-0.02em}.kpi-value.accent{color:var(--accent-600)}.kpi-value.success{color:var(--success)}.kpi-trend{font-size:.68rem;font-weight:600;margin-top:6px}.kpi-trend.up{color:var(--success)}.kpi-trend.down{color:var(--danger)}
.grid-2{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-bottom:20px}
.card{background:var(--cream-50);border:1px solid var(--cream-300);border-radius:8px;padding:20px}.card-title{font-size:.85rem;font-weight:700;color:var(--ink-900);margin-bottom:16px;padding-bottom:12px;border-bottom:1px solid var(--cream-200)}
.bar-chart{display:flex;align-items:flex-end;gap:12px;height:200px;padding-top:20px}.bar-col{flex:1;display:flex;flex-direction:column;align-items:center;gap:8px}.bar-wrap{width:100%;height:100%;display:flex;align-items:flex-end}.bar{width:100%;background:var(--accent-600);border-radius:4px 4px 0 0;min-height:4px}.bar-label{font-size:.68rem;color:var(--ink-500);font-weight:600}.bar-val{font-size:.72rem;color:var(--ink-900);font-weight:700;font-variant-numeric:tabular-nums}
.donut-wrap{display:flex;align-items:center;gap:24px}.donut{width:160px;height:160px;border-radius:50%;background:conic-gradient(var(--accent-600) 0% 45%,var(--accent-400) 45% 80%,var(--cream-400) 80% 100%);position:relative;display:flex;align-items:center;justify-content:center}.donut::after{content:'';position:absolute;inset:36px;background:var(--cream-50);border-radius:50%}
.table{width:100%;border-collapse:collapse}.table th{text-align:right;padding:12px 16px;font-size:.72rem;font-weight:700;color:var(--ink-500);letter-spacing:.05em;border-bottom:2px solid var(--cream-300);white-space:nowrap}.table td{padding:14px 16px;font-size:.82rem;color:var(--ink-900);border-bottom:1px solid var(--cream-200);font-variant-numeric:tabular-nums}.table tr:hover td{background:var(--cream-100)}.table .num{font-weight:800}
.badge{display:inline-block;padding:3px 10px;border-radius:6px;font-size:.68rem;font-weight:700;white-space:nowrap}.badge.mustard{background:var(--accent-600);color:var(--cream-50)}
.activity-item{display:flex;align-items:flex-start;gap:12px;padding:10px 0;border-bottom:1px solid var(--cream-200)}.activity-item:last-child{border-bottom:none}.activity-dot{width:8px;height:8px;border-radius:50%;background:var(--accent-600);margin-top:6px;flex-shrink:0}.activity-body{flex:1}.activity-text{font-size:.82rem;color:var(--ink-900);font-weight:500}.activity-meta{font-size:.7rem;color:var(--ink-500);margin-top:2px}
@media(max-width:780px){.section-divider{margin-bottom:16px}.section-divider .num{width:34px;height:34px;font-size:.95rem}.section-divider .name{font-size:1.1rem}.section-divider .desc{display:none}.kpi-row{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-bottom:16px}.kpi-card{padding:14px}.kpi-value{font-size:1.3rem}.grid-2{grid-template-columns:1fr;gap:12px;margin-bottom:12px}.card{padding:14px;border-radius:14px}.bar-chart{height:170px;gap:7px}.donut-wrap{gap:16px}.donut{width:124px;height:124px}.donut::after{inset:28px}.activity-text{font-size:.78rem}.table{font-size:.75rem}}
`}</style></>);}
