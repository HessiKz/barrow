'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

function Bell() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#7A6E54" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3a6 6 0 0 1 6 6c0 4 2 6 2 6H4s2-2 2-6a6 6 0 0 1 6-6z"/><path d="M10 19a2 2 0 0 0 4 0"/>
    </svg>
  );
}

function PackageBox() {
  return (
    <svg width="32" height="32" viewBox="0 0 48 48" fill="none">
      <rect x="10" y="16" width="28" height="22" rx="3" stroke="#C8862E" strokeWidth="2" fill="rgba(200,134,46,0.08)"/>
      <path d="M10 22 L24 12 L38 22" stroke="#C8862E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      <line x1="24" y1="12" x2="24" y2="38" stroke="#C8862E" strokeWidth="1.5" strokeDasharray="3 2"/>
    </svg>
  );
}

function BoxIcon() { return (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#7A6E54" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l9-5 9 5"/><path d="M12 4v6"/><rect x="3" y="9" width="18" height="11" rx="2"/></svg>); }
function ChartIcon() { return (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#7A6E54" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="13" width="4" height="7" rx="1"/><rect x="10" y="8" width="4" height="12" rx="1"/><rect x="17" y="4" width="4" height="16" rx="1"/></svg>); }
function ClockIcon() { return (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#7A6E54" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>); }
function WalletIcon() { return (<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#7A6E54" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><rect x="15" y="11" width="4" height="4" rx="1"/></svg>); }

const ACTIVE_STATUSES = ['placed', 'matched', 'picked_up', 'in_transit'];

function toPersian(n: number): string {
  return n.toLocaleString('fa-IR');
}

export default function CustomerDashboard() {
  const router = useRouter();

  const { data: profile } = useQuery({ queryKey: ['profile'], queryFn: async () => { const r = await fetch('/api/auth/me'); return r.json(); } });
  const { data: orders } = useQuery({ queryKey: ['orders'], queryFn: async () => { const r = await fetch('/api/orders'); return r.json(); } });
  const { data: wallet } = useQuery({ queryKey: ['wallet'], queryFn: async () => { const r = await fetch('/api/wallet'); return r.json(); } });

  const orderList = Array.isArray(orders) ? orders : [];
  const activeOrder = orderList.find((o: any) => ACTIVE_STATUSES.includes(o.status));
  const recentOrders = orderList.slice(0, 3);

  const thisMonth = orderList.filter((o: any) => {
    if (!o.createdAt) return false;
    const d = new Date(o.createdAt);
    const now = new Date();
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  });
  const ordersThisMonth = thisMonth.length;
  const totalSpent = thisMonth.reduce((sum: number, o: any) => sum + (o.finalPrice || o.quotedPrice || 0), 0);
  const completed = orderList.filter((o: any) => o.status === 'delivered');
  const totalMinutes = completed.reduce((sum: number, o: any) => {
    if (!o.deliveredAt || !o.createdAt) return sum;
    const diff = new Date(o.deliveredAt).getTime() - new Date(o.createdAt).getTime();
    return sum + Math.floor(diff / 60000);
  }, 0);
  const avgMinutes = completed.length > 0 ? Math.round(totalMinutes / completed.length) : null;

  const name = profile?.fullName || 'کاربر';
  const balance = wallet?.balance ?? null;

  const statusLabel = (s: string) => {
    const labels: Record<string, string> = { placed: 'در انتظار پیک', matched: 'پیک یافت شد', picked_up: 'در حال ارسال', in_transit: 'در مسیر', delivered: 'تحویل شد', cancelled: 'لغو شد' };
    return labels[s] || s;
  };

  return (
    <>
      <div className="dhdr">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div className="logo-box"><span style={{ fontSize: '1.1rem', fontWeight: 900, color: '#C8862E', marginTop: 1 }}>ب</span></div>
          <span className="brand">بارو</span>
        </div>
        <span className="welcome">سلام، {name}</span>
        <Link href="/customer/notifications" className="bell-link"><Bell /></Link>
      </div>

      <div className="body">

        {/* New Order CTA */}
        <div className="cta-card animate-scale-in">
          <div className="cta-bg" />
          <div style={{ display: 'flex', gap: 14, alignItems: 'center', position: 'relative', zIndex: 1 }}>
            <PackageBox />
            <div style={{ flex: 1 }}>
              <div className="cta-title">سفارش جدید</div>
              <div className="cta-sub">بار خود را با پیک پیاده، دوچرخه یا گاری ارسال کنید</div>
            </div>
          </div>
          <button className="cta-btn" onClick={() => router.push('/order')}>شروع سفارش ←</button>
          <div className="cta-sparkle cta-sparkle-1" /><div className="cta-sparkle cta-sparkle-2" /><div className="cta-sparkle cta-sparkle-3" />
        </div>

        {/* Active Order */}
        {activeOrder && (
          <div style={{ marginBottom: 20 }}>
            <div className="section-hdr" style={{ padding: '0 0 8px' }}>
              <div className="section-title">سفارش فعال<span className="live-dot" style={{ display: 'inline-block', marginRight: 6 }} /></div>
              <Link href="/customer/orders" className="section-link">همه ›</Link>
            </div>
            <div className="card active-card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                <span className="pb-id">{activeOrder.orderNumber}</span>
                <span className="badge badge-live">{statusLabel(activeOrder.status)}</span>
              </div>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 10 }}>
                <div className="icon-box"><BoxIcon /></div>
                <div style={{ flex: 1 }}>
                  <div className="route-text">{activeOrder.originAddress} → {activeOrder.destinationAddress}</div>
                  <div className="route-meta">{activeOrder.walkingDistanceM ? Math.round(activeOrder.walkingDistanceM / 1000 * 10) / 10 + ' ک.م' : ''} · {activeOrder.declaredWeightKg} کg</div>
                </div>
                <div className="price-text">{toPersian(activeOrder.quotedPrice)}</div>
              </div>
              <Link href={`/order/track/${activeOrder.id}`}><button className="btn-track" style={{ width: '100%', marginTop: 12 }}>پیگیری زنده ←</button></Link>
            </div>
          </div>
        )}

        {/* Quick Stats */}
        <div className="section-hdr" style={{ padding: '6px 0 10px' }}><div className="section-title">خلاصه فعالیت</div></div>
        <div className="stats-row animate-slide-up">
          <div className="stat-card">
            <div className="stat-icon"><BoxIcon /></div>
            <div className="stat-val">{toPersian(ordersThisMonth) || '—'}</div>
            <div className="stat-label">سفارش این ماه</div>
          </div>
          <div className="stat-card">
            <div className="stat-icon"><ChartIcon /></div>
            <div className="stat-val accent">{totalSpent > 999999 ? (totalSpent / 1000000).toFixed(1) + ' م' : toPersian(totalSpent) || '—'}</div>
            <div className="stat-label">مجموع پرداختی</div>
          </div>
          <div className="stat-card">
            <div className="stat-icon"><ClockIcon /></div>
            <div className="stat-val">{avgMinutes !== null ? toPersian(avgMinutes) : '—'}</div>
            <div className="stat-label">میانگین دقایق</div>
          </div>
        </div>

        {/* Wallet */}
        <div className="section-hdr" style={{ padding: '16px 0 8px' }}>
          <div className="section-title">کیف پول</div>
          <Link href="/customer/wallet" className="section-link">مدیریت ›</Link>
        </div>
        <div className="card wallet-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="wallet-icon-circle"><WalletIcon /></div>
            <div style={{ flex: 1 }}>
              <div className="wallet-balance">{balance !== null ? `${toPersian(balance)} تومان` : '—'}</div>
            </div>
            <Link href="/customer/wallet"><button className="btn-ghost">افزایش موجودی</button></Link>
          </div>
        </div>

        {/* Recent Orders */}
        <div className="section-hdr" style={{ padding: '16px 0 8px' }}>
          <div className="section-title">سفارش‌های اخیر</div>
          <Link href="/customer/orders" className="section-link">همه ›</Link>
        </div>
        {recentOrders.length === 0 && (
          <div className="empty-state">
            <div className="empty-icon"><PackageBox /></div>
            <div className="empty-text">هنوز سفارشی ثبت نکردید</div>
            <button className="cta-btn" style={{ marginTop: 12, width: 'auto', padding: '10px 24px' }} onClick={() => router.push('/order')}>ثبت اولین سفارش</button>
          </div>
        )}
        {recentOrders.map((o: any, i: number) => {
          const dotClass = o.status === 'delivered' ? 'dot-success' : o.status === 'cancelled' ? 'dot-danger' : '';
          return (
            <div key={o.id} className={`order-row animate-fade-in ${i === recentOrders.length - 1 ? 'mb-0' : ''}`}
              style={{ animationDelay: `${i * 0.1}s` }} onClick={() => router.push(`/customer/orders/${o.id}`)}>
              <div className={`order-dot ${dotClass}`} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="order-row-route">{o.originAddress} → {o.destinationAddress}</div>
                <div className="order-row-meta">{o.createdAt ? new Date(o.createdAt).toLocaleDateString('fa-IR') : ''}</div>
              </div>
              <div className="order-row-price">{toPersian(o.quotedPrice)}</div>
            </div>
          );
        })}
      </div>

      <style>{`
        .dhdr{display:flex;align-items:center;padding:4px 20px 12px;border-bottom:1px solid #F5EFD9;gap:8px;position:sticky;top:0;z-index:10;background:rgba(253,252,248,0.85);backdrop-filter:blur(12px)}
        .logo-box{width:34px;height:34px;border-radius:6px;background:rgba(200,134,46,0.12);display:flex;align-items:center;justify-content:center;flex-shrink:0}
        .brand{font-size:1.05rem;font-weight:900;color:#C8862E;letter-spacing:-0.02em}
        .welcome{font-size:0.88rem;font-weight:700;color:#2C2418;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .bell-link{width:30px;height:30px;display:flex;align-items:center;justify-content:center;position:relative;flex-shrink:0;color:inherit;text-decoration:none}
        .bell-link::after{content:'';position:absolute;top:2px;right:2px;width:8px;height:8px;background:#C8862E;border-radius:50%;border:1.5px solid #FDFCF8}
        .body{padding:0 20px 24px}

        .cta-card{position:relative;overflow:hidden;background:linear-gradient(135deg,rgba(200,134,46,0.08),rgba(200,134,46,0.02));border:1px solid rgba(200,134,46,0.18);border-radius:14px;padding:18px 20px;margin:16px 0 20px}
        .cta-bg{position:absolute;top:-30px;right:-30px;width:120px;height:120px;border-radius:50%;background:radial-gradient(circle,rgba(200,134,46,0.1) 0%,transparent 70%);pointer-events:none}
        .cta-title{font-size:1.05rem;font-weight:900;color:#2C2418;margin-bottom:4px}
        .cta-sub{font-size:0.74rem;color:#7A6E54;line-height:1.5}
        .cta-btn{width:100%;padding:14px;background:#C8862E;color:#FDFCF8;font-family:'Vazirmatn',sans-serif;font-size:0.9rem;font-weight:700;border:none;border-radius:10px;cursor:pointer;margin-top:14px;position:relative;z-index:1;transition:transform 0.15s,box-shadow 0.15s}
        .cta-btn:active{transform:scale(0.97)}
        .cta-btn:hover{box-shadow:0 4px 14px rgba(200,134,46,0.3)}
        .cta-sparkle{position:absolute;width:6px;height:6px;border-radius:50%;background:#C8862E;pointer-events:none;opacity:0}
        .cta-sparkle-1{top:14px;right:16px;animation:sparkleFloat 3s ease-in-out infinite}
        .cta-sparkle-2{bottom:18px;right:40px;animation:sparkleFloat 3s ease-in-out 1s infinite}
        .cta-sparkle-3{top:22px;right:55px;animation:sparkleFloat 3s ease-in-out 2s infinite}

        .card{background:#FAF6EC;border:1px solid #F5EFD9;border-radius:10px;padding:16px;margin-bottom:12px}
        .active-card{border-color:rgba(200,134,46,0.3);background:rgba(200,134,46,0.03)}
        .pb-id{font-size:0.95rem;font-weight:900;color:#C8862E;letter-spacing:0.04em}
        .badge{display:inline-block;font-size:0.64rem;font-weight:700;padding:3px 10px;border-radius:6px}
        .badge-live{background:rgba(200,134,46,0.14);color:#C8862E}
        .icon-box{width:38px;height:38px;border-radius:8px;background:#EDE3C4;display:flex;align-items:center;justify-content:center;flex-shrink:0}
        .route-text{font-size:0.85rem;font-weight:800;color:#2C2418}
        .route-meta{font-size:0.7rem;color:#7A6E54;margin-top:2px}
        .price-text{font-size:0.92rem;font-weight:800;color:#C8862E}
        .live-dot{width:8px;height:8px;border-radius:50%;background:#C8862E;animation:livePulse 1.5s ease-in-out infinite}
        .btn-track{padding:10px 16px;background:#C8862E;color:#FDFCF8;border:none;border-radius:8px;font-family:'Vazirmatn',sans-serif;font-size:0.82rem;font-weight:700;cursor:pointer;transition:box-shadow 0.2s}
        .btn-track:hover{box-shadow:0 3px 12px rgba(200,134,46,0.25)}.btn-track:active{transform:scale(0.98)}

        .section-hdr{display:flex;align-items:center;justify-content:space-between}
        .section-title{font-size:0.85rem;font-weight:700;color:#2C2418;display:flex;align-items:center;gap:4px}
        .section-link{color:#C8862E;font-size:0.78rem;font-weight:600;text-decoration:none}

        .stats-row{display:flex;gap:8px;margin-bottom:10px}
        .stat-card{flex:1;padding:14px 8px;background:#FAF6EC;border:1px solid #F5EFD9;border-radius:10px;text-align:center}
        .stat-icon{margin-bottom:6px;display:flex;justify-content:center}
        .stat-val{font-size:1.2rem;font-weight:800;color:#2C2418}
        .stat-val.accent{color:#C8862E}
        .stat-label{font-size:0.62rem;color:#7A6E54;font-weight:600;margin-top:3px}

        .wallet-card{padding:14px 16px}
        .wallet-icon-circle{width:40px;height:40px;border-radius:50%;background:#EDE3C4;display:flex;align-items:center;justify-content:center;flex-shrink:0}
        .wallet-balance{font-size:0.95rem;font-weight:800;color:#2C2418}
        .btn-ghost{padding:8px 16px;background:transparent;color:#C8862E;font-family:'Vazirmatn',sans-serif;font-size:0.76rem;font-weight:700;border:1.5px solid rgba(200,134,46,0.3);border-radius:8px;cursor:pointer;white-space:nowrap;transition:background 0.15s}
        .btn-ghost:hover{background:rgba(200,134,46,0.06)}

        .order-row{display:flex;align-items:center;gap:12px;padding:13px 14px;background:#FAF6EC;border:1px solid #F5EFD9;border-radius:10px;margin-bottom:8px;cursor:pointer;transition:background 0.15s}
        .order-row:hover{background:#F5EFD9}
        .order-dot{width:10px;height:10px;border-radius:50%;background:#C8862E;flex-shrink:0}
        .order-dot.dot-success{background:#4A7C59}
        .order-dot.dot-danger{background:#A04545}
        .order-row-route{font-size:0.8rem;font-weight:700;color:#2C2418;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .order-row-meta{font-size:0.68rem;color:#7A6E54;margin-top:2px}
        .order-row-price{font-size:0.82rem;font-weight:700;color:#C8862E;flex-shrink:0}

        .empty-state{text-align:center;padding:28px 20px;background:#FAF6EC;border:1px solid #F5EFD9;border-radius:10px;margin-bottom:8px}
        .empty-icon{opacity:0.4;margin-bottom:10px;display:flex;justify-content:center}
        .empty-text{font-size:0.82rem;color:#7A6E54;font-weight:600}

        .animate-scale-in{animation:scaleIn 0.45s cubic-bezier(0.22,1,0.36,1) both}
        .animate-slide-up{animation:slideUp 0.5s cubic-bezier(0.22,1,0.36,1) both;animation-delay:0.1s}
        .animate-fade-in{animation:fadeIn 0.4s ease-out both}

        @keyframes scaleIn{from{opacity:0;transform:scale(0.95)}to{opacity:1;transform:scale(1)}}
        @keyframes slideUp{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:translateY(0)}}
        @keyframes fadeIn{from{opacity:0}to{opacity:1}}
        @keyframes livePulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:0.4;transform:scale(1.6)}}
        @keyframes sparkleFloat{0%,100%{opacity:0;transform:translateY(0) scale(0.5)}50%{opacity:0.7;transform:translateY(-8px) scale(1)}}

        @media (prefers-reduced-motion: reduce) {
          .animate-scale-in,.animate-slide-up,.animate-fade-in{animation:none}
          .live-dot{animation:none}.cta-sparkle{display:none}
        }
      `}</style>
    </>
  );
}
