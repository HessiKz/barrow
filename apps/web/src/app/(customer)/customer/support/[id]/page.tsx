'use client';

import { use } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { formatJalaliFull } from '@barrow/types';

export default function TicketChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [msg, setMsg] = useState('');

  const { data } = useQuery({
    queryKey: ['ticket', id],
    queryFn: async () => (await fetch(`/api/tickets/${id}/messages`)).json(),
  });

  const send = useMutation({
    mutationFn: async () => {
      await fetch(`/api/tickets/${id}/messages`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg }),
      });
    },
    onSuccess: () => setMsg(''),
  });

  return (
    <>
      <div className="hdr" style={{ paddingBottom: 12 }}>
        <button className="back" type="button" onClick={() => window.history.back()}>‹</button>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 800, fontSize: '0.85rem' }}>سفارش من دیر تحویل داده شد</div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 2 }}>
            <span className="status-pill success" style={{ fontSize: '0.6rem', padding: '2px 8px' }}>پاسخ داده شد</span>
            <span className="text-xs">۳ پیام</span>
          </div>
        </div>
      </div>
      <div className="px-5 py-4" style={{ paddingBottom: 'calc(160px + env(safe-area-inset-bottom, 0px))' }}>
        {(Array.isArray(data) ? data : []).map((m: any, i: number) => (
          <div key={m.id ?? i} className={`chat-bubble ${m.role === 'admin' ? 'admin' : 'user'}`}>
            {m.message}
            <div className={`chat-meta ${m.role === 'admin' ? 'admin-meta' : ''}`}>
              {m.role === 'admin' ? 'پشتیبانی بارو' : ''} · {m.createdAt ? formatJalaliFull(m.createdAt) : ''}
            </div>
          </div>
        ))}
      </div>
      <div className="chat-input">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1677bb" strokeWidth="1.8"><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>
        <input className="input" type="text" placeholder="پیام خود را بنویسید…" value={msg} onChange={e => setMsg(e.target.value)} style={{ background: 'var(--cream-50)', flex: 1, padding: '10px 14px' }} />
        <button className="btn-sm-mustard" style={{ padding: '10px 14px' }} onClick={() => send.mutate()}>ارسال</button>
      </div>
      <style>{`
        .hdr { display: flex; align-items: center; padding: 8px 20px 12px; border-bottom: 1px solid var(--cream-200); gap: 8px; }
        .back { font-size: 1.8rem; font-weight: 600; color: var(--accent-600); cursor: pointer; line-height: 1; }
        .status-pill { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 0.7rem; font-weight: 700; background: rgba(74,124,89,0.15); color: var(--success); }
        .text-xs { font-size: 0.72rem; color: var(--ink-500); }
        .chat-bubble { padding: 10px 14px; border-radius: 12px 12px 12px 2px; max-width: 78%; margin: 4px 0 12px; font-size: 0.82rem; line-height: 1.5; }
        .chat-bubble.user { background: var(--cream-100); color: var(--ink-900); margin-inline-start: 20%; }
        .chat-bubble.admin { background: var(--accent-600); color: var(--cream-50); margin-inline-end: auto; border-radius: 12px 12px 2px 12px; }
        .chat-meta { font-size: 0.62rem; color: var(--ink-500); margin-top: 4px; }
        .chat-meta.admin-meta { color: color-mix(in srgb, var(--cream-50) 75%, transparent); }
        .chat-input { position: fixed; bottom: calc(76px + env(safe-area-inset-bottom, 0px)); left: 50%; transform: translateX(-50%); width: 100%; max-width: 420px; padding: 10px 16px; background: var(--cream-100); border-top: 1px solid var(--cream-200); display: flex; gap: 8px; align-items: center; }
        .input { border: 1px solid var(--cream-300); border-radius: 8px; font-family: 'Vazirmatn', sans-serif; font-size: 0.95rem; color: var(--ink-900); outline: none; }
        .input::placeholder { color: var(--ink-300); }
        .btn-sm-mustard { background: var(--accent-600); color: var(--cream-50); border: none; border-radius: 6px; font-size: 0.78rem; font-weight: 700; cursor: pointer; font-family: 'Vazirmatn', sans-serif; }
      `}</style>
    </>
  );
}
