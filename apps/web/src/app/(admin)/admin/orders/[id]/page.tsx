'use client';

import Link from 'next/link';
import { use, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatJalaliPretty, toPersianDigits } from '@barrow/types';
import { formatOrderFare } from '@/lib/admin/format';
import { formatKm } from '@/lib/admin/format';
import { AdminEmpty, AdminError, AdminPage } from '@/components/admin/AdminPage';
import { ORDER_STATUS_FA, ROLE_FA, TIER_FA, badgeClass } from '@/lib/admin/labels';

type ChatMsg = { id: string; senderRole: string; message: string; createdAt: string };

type Order = {
  id: string;
  orderNumber: string;
  customerName: string;
  courierName: string;
  courierId?: string | null;
  tier: string;
  originAddress: string;
  destinationAddress: string;
  walkingDistanceM?: number | null;
  declaredWeightKg: number;
  quotedPrice: number;
  finalPrice?: number | null;
  status: string;
  matchedAt?: string | null;
  pickedUpAt?: string | null;
  deliveredAt?: string | null;
  cancelledAt?: string | null;
  createdAt: string;
  messages?: ChatMsg[];
  messageCount?: number;
};

export default function OrderDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const qc = useQueryClient();
  const [err, setErr] = useState('');
  const { data: o, isLoading, isError } = useQuery<Order>({
    queryKey: ['admin-order', id],
    queryFn: async () => {
      const res = await fetch(`/api/admin/orders/${id}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'یافت نشد');
      return json;
    },
  });
  const cancel = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/admin/orders/${id}/cancel`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'لغو نشد');
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-order', id] }),
    onError: (e: Error) => setErr(e.message),
  });

  const canCancel = o && !['delivered', 'paid', 'closed', 'cancelled'].includes(o.status);

  return (
    <AdminPage num="۳" title="جزئیات سفارش" desc={o ? toPersianDigits(o.orderNumber) : '—'}>
      {isLoading ? <AdminEmpty text="در حال بارگذاری…" /> : null}
      {isError ? <AdminError text="این سفارش پیدا نشد." /> : null}
      {o ? (
        <>
          <div className="grid-2">
            <div className="card">
              <div className="card-title">اطلاعات سفارش</div>
              <table className="kv"><tbody>
                <tr><td>شماره</td><td className="num">{toPersianDigits(o.orderNumber)}</td></tr>
                <tr><td>مشتری</td><td>{o.customerName}</td></tr>
                <tr><td>پیک</td><td>{o.courierId ? <Link href={`/admin/couriers/${o.courierId}`}>{o.courierName}</Link> : '—'}</td></tr>
                <tr><td>نوع</td><td>{TIER_FA[o.tier] || o.tier}</td></tr>
                <tr><td>مسیر</td><td>{o.originAddress} ← {o.destinationAddress}</td></tr>
                <tr><td>مسافت</td><td>{formatKm(o.walkingDistanceM)}</td></tr>
                <tr><td>وزن اعلامی</td><td>{toPersianDigits(o.declaredWeightKg)} کg</td></tr>
                <tr><td>مبلغ</td><td className="num" style={{ color: 'var(--accent-600)', fontWeight: 800 }}>{formatOrderFare(o)}</td></tr>
                <tr><td>وضعیت</td><td><span className={`badge ${badgeClass(o.status)}`}>{ORDER_STATUS_FA[o.status] || o.status}</span></td></tr>
              </tbody></table>
            </div>
            <div className="card">
              <div className="card-title">زمان‌بندی</div>
              <div className="v-timeline">
                <Step title="ثبت سفارش" at={o.createdAt} state="done" />
                <Step title="انتخاب پیک" at={o.matchedAt} state={o.matchedAt ? 'done' : o.status === 'placed' ? 'current' : ''} />
                <Step title="دریافت بار" at={o.pickedUpAt} state={o.pickedUpAt ? 'done' : o.matchedAt && !o.deliveredAt ? 'current' : ''} />
                <Step title="تحویل بار" at={o.deliveredAt} state={o.deliveredAt ? 'done' : o.pickedUpAt ? 'current' : ''} />
                {o.cancelledAt ? <Step title="لغو شد" at={o.cancelledAt} state="done" /> : null}
              </div>
            </div>
          </div>
          <div className="card" style={{ marginBottom: 20 }}>
            <div className="card-title">
              گفتگوی سفارش
              {o.messageCount ? ` · ${toPersianDigits(o.messageCount)} پیام` : ''}
            </div>
            {(o.messages ?? []).length === 0 ? (
              <AdminEmpty text="پیامی بین فرستنده و سفیر ثبت نشده." />
            ) : (
              (o.messages ?? []).map((m) => (
                <div key={m.id} className={`chat-bubble ${m.senderRole === 'courier' ? 'admin' : 'user'}`}>
                  <div className="chat-meta" style={m.senderRole === 'courier' ? { color: 'color-mix(in srgb, var(--cream-50) 75%, transparent)', marginBottom: 4 } : undefined}>
                    {ROLE_FA[m.senderRole] || m.senderRole} · {formatJalaliPretty(m.createdAt)}
                  </div>
                  {m.message}
                </div>
              ))
            )}
          </div>
          <div className="btn-row">
            <Link className="btn btn-outline" href="/admin/orders">بازگشت به فهرست</Link>
            <Link className="btn btn-outline" href="/admin/chats">همه گفتگوها</Link>
            {canCancel ? (
              <button type="button" className="btn btn-outline danger" disabled={cancel.isPending} onClick={() => cancel.mutate()}>
                {cancel.isPending ? 'در حال لغو…' : 'لغو سفارش'}
              </button>
            ) : null}
            {err ? <span style={{ color: 'var(--danger)', fontSize: '.8rem' }}>{err}</span> : null}
          </div>
        </>
      ) : null}
    </AdminPage>
  );
}

function Step({ title, at, state }: { title: string; at?: string | null; state: string }) {
  return (
    <div className={`v-tl-item ${state}`}>
      <div className="v-tl-item-title">{title}</div>
      {at ? <div className="v-tl-item-meta">{formatJalaliPretty(at)}</div> : null}
    </div>
  );
}
