'use client';

import type { ReactNode } from 'react';

export function AdminPage({
  num,
  title,
  desc,
  children,
}: {
  num: string;
  title: string;
  desc: string;
  children: ReactNode;
}) {
  return (
    <>
      <div className="sec">
        <div className="sec-num">{num}</div>
        <div className="sec-name">{title}</div>
        <div className="sec-desc">{desc}</div>
      </div>
      {children}
      <style>{ADMIN_CSS}</style>
    </>
  );
}

export function AdminEmpty({ text }: { text: string }) {
  return <div className="admin-empty">{text}</div>;
}

export function AdminError({ text }: { text: string }) {
  return <div className="admin-empty is-error">{text}</div>;
}

const ADMIN_CSS = `
.sec{display:flex;align-items:center;gap:12px;margin-bottom:24px}
.sec-num{width:40px;height:40px;background:var(--accent-600);color:var(--cream-50);border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:1.1rem;font-weight:800}
.sec-name{font-size:1.4rem;font-weight:800;color:var(--ink-900)}
.sec-desc{font-size:.82rem;color:var(--ink-500);margin-right:8px}
.card{background:var(--cream-50);border:1px solid var(--cream-300);border-radius:8px;padding:20px}
.card-title{font-size:.85rem;font-weight:700;color:var(--ink-900);margin-bottom:16px;padding-bottom:12px;border-bottom:1px solid var(--cream-200)}
.grid-2{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-bottom:20px}
.filter-bar{display:flex;align-items:center;gap:12px;margin-bottom:20px;flex-wrap:wrap}
.input,.select{padding:10px 14px;background:var(--cream-50);border:1px solid var(--cream-300);border-radius:8px;font-family:'Vazirmatn',sans-serif;font-size:.85rem;color:var(--ink-900);outline:none}
.form-grid{display:flex;flex-direction:column;gap:8px}
.label{font-size:.72rem;font-weight:700;color:var(--ink-500);letter-spacing:.05em}
.table{width:100%;border-collapse:collapse}
.table th{text-align:right;padding:12px 16px;font-size:.72rem;font-weight:700;color:var(--ink-500);letter-spacing:.05em;border-bottom:2px solid var(--cream-300);white-space:nowrap}
.table td{padding:14px 16px;font-size:.82rem;color:var(--ink-900);border-bottom:1px solid var(--cream-200);font-variant-numeric:tabular-nums}
.table tr:hover td{background:var(--cream-100)}
.table .num{font-weight:800}
.table a{color:inherit;font-weight:700}
.badge{display:inline-block;padding:3px 10px;border-radius:6px;font-size:.68rem;font-weight:700;white-space:nowrap}
.badge.mustard{background:var(--accent-600);color:var(--cream-50)}
.badge.success{background:rgba(74,124,89,0.14);color:var(--success)}
.badge.danger{background:rgba(160,69,69,0.14);color:var(--danger)}
.badge.muted{background:var(--cream-200);color:var(--ink-500)}
.badge.light{background:color-mix(in srgb, var(--accent-600) 15%, transparent);color:var(--accent-600)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:10px 18px;border:none;border-radius:8px;font-family:'Vazirmatn',sans-serif;font-size:.82rem;font-weight:700;cursor:pointer}
.btn:disabled{opacity:.5;cursor:not-allowed}
.btn-sm{padding:6px 12px;font-size:.75rem}
.btn-primary{background:var(--accent-600);color:var(--cream-50)}
.btn-outline{background:var(--cream-50);color:var(--ink-900);border:1px solid var(--cream-300)}
.btn-outline.danger{border-color:var(--danger);color:var(--danger)}
.btn-outline.mustard{border-color:var(--accent-600);color:var(--accent-600)}
.btn-row{display:flex;gap:8px;flex-wrap:wrap}
.chips{display:flex;gap:8px;margin-bottom:16px;flex-wrap:wrap}
.chip{padding:6px 14px;background:var(--cream-50);border:1px solid var(--cream-300);border-radius:999px;font-size:.78rem;font-weight:600;color:var(--ink-500);cursor:pointer}
.chip.active{background:var(--accent-600);color:var(--cream-50);border-color:var(--accent-600)}
.admin-empty{padding:28px 16px;text-align:center;color:var(--ink-500);font-size:.85rem;font-weight:600}
.admin-empty.is-error{color:var(--danger)}
.kv{width:100%;border-collapse:collapse}
.kv td{padding:8px 0;font-size:.82rem;color:var(--ink-500)}
.kv td:last-child{text-align:left;color:var(--ink-900);font-weight:600;font-variant-numeric:tabular-nums}
.kpi-row{display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-bottom:24px}
.kpi-card{background:var(--cream-50);border:1px solid var(--cream-300);border-radius:8px;padding:20px}
.kpi-label{font-size:.72rem;font-weight:600;color:var(--ink-500);letter-spacing:.05em;margin-bottom:8px}
.kpi-value{font-size:1.8rem;font-weight:900;color:var(--ink-900);font-variant-numeric:tabular-nums}
.kpi-value.accent{color:var(--accent-600)}
.kpi-value.success{color:var(--success)}
.kpi-trend{font-size:.68rem;font-weight:600;margin-top:6px;color:var(--ink-500)}
.bar-chart{display:flex;align-items:flex-end;gap:12px;height:200px;padding-top:20px}
.bar-col{flex:1;display:flex;flex-direction:column;align-items:center;gap:8px}
.bar-wrap{width:100%;height:100%;display:flex;align-items:flex-end}
.bar{width:100%;background:var(--accent-600);border-radius:4px 4px 0 0;min-height:4px}
.bar-label{font-size:.68rem;color:var(--ink-500);font-weight:600}
.bar-val{font-size:.72rem;color:var(--ink-900);font-weight:700}
.activity-item{display:flex;align-items:flex-start;gap:12px;padding:10px 0;border-bottom:1px solid var(--cream-200)}
.activity-item:last-child{border-bottom:none}
.activity-dot{width:8px;height:8px;border-radius:50%;background:var(--accent-600);margin-top:6px;flex-shrink:0}
.activity-text{font-size:.82rem;color:var(--ink-900);font-weight:500}
.activity-meta{font-size:.7rem;color:var(--ink-500);margin-top:2px}
.v-timeline{margin:12px 0;padding-inline-end:18px;border-inline-end:2px solid var(--cream-200)}
.v-tl-item{position:relative;padding:6px 0 14px 16px;font-size:.8rem}
.v-tl-item::before{content:'';position:absolute;right:-23px;top:10px;width:12px;height:12px;border-radius:50%;background:var(--cream-300);border:2px solid var(--cream-50)}
.v-tl-item.done::before{background:var(--accent-600)}
.v-tl-item.current::before{background:var(--accent-500);box-shadow:0 0 0 3px rgba(217,155,66,0.25)}
.v-tl-item-title{font-weight:700;color:var(--ink-900)}
.v-tl-item-meta{color:var(--ink-500);margin-top:2px;font-size:.7rem}
.chat-bubble{padding:10px 14px;border-radius:12px 12px 12px 2px;max-width:78%;margin:4px 0 12px;font-size:.82rem;line-height:1.5}
.chat-bubble.user{background:var(--cream-100);color:var(--ink-900);margin-inline-start:20%}
.chat-bubble.admin{background:var(--accent-600);color:var(--cream-50);margin-inline-end:auto;border-radius:12px 12px 2px 12px}
.chat-meta{font-size:.62rem;color:var(--ink-500);margin-top:4px}
@media(max-width:780px){
  .sec-desc{display:none}
  .kpi-row,.grid-2{grid-template-columns:1fr}
  .kpi-value{font-size:1.3rem}
}
`;
