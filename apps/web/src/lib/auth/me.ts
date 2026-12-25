'use client';

import { useQuery } from '@tanstack/react-query';
import { sessionMissing, sessionSeen } from '@/lib/auth/personal-data';

export type KycStatus = 'pending' | 'approved' | 'rejected' | 'needs_in_person_review' | string;

export type MeCourier = {
  kycStatus: KycStatus;
  tier: string;
  rejectionReason?: string | null;
  hasDocuments?: boolean;
  /** False while the registration was never sent for review. */
  submitted?: boolean;
  selfiePhotoUrl?: string | null;
  vehiclePhotoUrl?: string | null;
  vehicleNotes?: string | null;
  isOnline: boolean;
  canAccept: boolean;
};

export type Me = {
  id: string;
  phone: string;
  role: 'customer' | 'courier' | 'admin' | string;
  fullName?: string | null;
  avatarUrl?: string | null;
  hasAvatar?: boolean;
  hasPassword?: boolean;
  isAdmin?: boolean;
  courier?: MeCourier | null;
};

export const ME_QUERY_KEY = ['auth-me'] as const;

export async function fetchMe(): Promise<Me> {
  const res = await fetch('/api/auth/me');
  if (res.status === 401 && typeof window !== 'undefined') sessionMissing();
  const data = (await res.json()) as Me & { error?: string };
  if (!res.ok) throw new Error(data.error ?? 'بارگذاری حساب ناموفق بود');
  if (data.id && typeof window !== 'undefined') sessionSeen(data.id);
  return data;
}

export function useMe() {
  return useQuery({ queryKey: ME_QUERY_KEY, queryFn: fetchMe, staleTime: 15_000 });
}

export const KYC_LABEL: Record<string, string> = {
  approved: 'تأیید شده',
  pending: 'در انتظار بررسی',
  needs_in_person_review: 'نیاز به مراجعه حضوری',
  rejected: 'رد شده',
};

export function kycLabel(status?: string | null): string {
  if (!status) return 'ثبت نشده';
  return KYC_LABEL[status] ?? 'در انتظار بررسی';
}

export function kycTone(status?: string | null): 'ok' | 'wait' | 'bad' {
  if (status === 'approved') return 'ok';
  if (status === 'rejected') return 'bad';
  return 'wait';
}
