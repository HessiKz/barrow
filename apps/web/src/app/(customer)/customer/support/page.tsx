'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { formatJalaliFull } from '@barrow/types';

export default function SupportPage() {
  const { data } = useQuery({ queryKey: ['tickets'], queryFn: async () => (await fetch('/api/tickets')).json() });
  const items = Array.isArray(data) ? data : [];

  return (
    <>
      <div className="hdr"><button className="back" type="button" onClick={() => window.history.back()}>‹</button><span className="hdr-title">پشتیبانی</span></div>
      <div className="px-5 py-4">
        <div className="card" style={{ background: 'var(--cream-200)', borderColor: 'var(--cream-300)' }}>
          <div className="text-xs">تلفن پشتیبانی</div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
            <div style={{ fontWeight: 800, fontSize: '1.1rem', color: 'var(--ink-900)', direction: 'ltr' }}>۰۲۱-۹۱۰۰۵۵۵۵</div>
            <button className="btn-sm-outline">تماس</button>
          </div>
        </div>
        <div className="label" style={{ marginTop: 16 }}>تیکت‌های من</div>
        <Link href="/customer/support/new"><button className="btn-outline" style={{ marginBottom: 12 }}>+ تیکت جدید</button></Link>
        {items.length === 0 && <div className="empty-state">تیکتی ندارید.</div>}
        {items.map((t: any) => (
          <Link key={t.id} href={`/customer/support/${t.id}`} className="card" style={{ display: 'block', textDecoration: 'none' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <div style={{ fontWeight: 800, color: 'var(--ink-900)' }}>{t.subject}</div>
              <span className={`status-pill ${t.status === 'answered' ? 'success' : t.status === 'closed' ? 'muted' : 'mustard'}`}>
                {t.status === 'answered' ? 'پاسخ داده شد' : t.status === 'closed' ? 'بسته شده' : 'باز'}
              </span>
            </div>
            <div className="text-xs">{formatJalaliFull(t.createdAt)} · {t.messageCount ?? '۱'} پیام</div>
          </Link>
        ))}
      </div>
      <style>{`
        .hdr { display: flex; align-items: center; padding: 8px 20px 12px; border-bottom: 1px solid var(--cream-200); gap: 8px; }
        .back { font-size: 1.8rem; font-weight: 600; color: var(--accent-600); cursor: pointer; line-height: 1; }
        .hdr-title { font-size: 1rem; font-weight: 800; color: var(--ink-900); flex: 1; }
        .card { background: var(--cream-100); border: 1px solid var(--cream-200); border-radius: 8px; padding: 16px; margin-bottom: 14px; }
        .text-xs { font-size: 0.72rem; color: var(--ink-500); }
        .btn-sm-outline { padding: 6px 14px; background: transparent; color: var(--accent-600); border: 1px solid var(--accent-600); border-radius: 6px; font-size: 0.78rem; font-weight: 700; cursor: pointer; font-family: 'Vazirmatn', sans-serif; }
        .label { font-size: 0.72rem; font-weight: 700; color: var(--ink-500); letter-spacing: 0.08em; margin: 16px 0 10px; }
        .btn-outline { width: 100%; padding: 14px; background: var(--cream-50); color: var(--ink-900); border: 1px solid var(--accent-600); font-size: 0.9rem; font-weight: 700; border-radius: 8px; cursor: pointer; font-family: 'Vazirmatn', sans-serif; }
        .empty-state { padding: 36px 20px; text-align: center; color: var(--ink-500); }
        .status-pill { display: inline-block; padding: 3px 12px; border-radius: 999px; font-size: 0.7rem; font-weight: 700; background: var(--cream-200); color: var(--ink-500); }
        .status-pill.mustard { background: var(--accent-600); color: var(--cream-50); }
        .status-pill.success { background: rgba(74,124,89,0.15); color: var(--success); }
        .status-pill.muted { background: var(--cream-200); color: var(--ink-500); }
      `}</style>
    </>
  );
}
