'use client';

import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/http/api';
import { offerPollMs, type AcceptResponse, type OfferResponse } from '@/lib/courier/offer';

export const COURIER_OFFER_KEY = ['courier-offer'] as const;

export function fetchOffer(): Promise<OfferResponse> {
  return apiFetch<OfferResponse>('/api/courier/offer');
}

export function acceptOffer(id: string): Promise<AcceptResponse> {
  return apiFetch<AcceptResponse>(`/api/courier/offers/${encodeURIComponent(id)}/accept`, { method: 'POST' });
}

export function declineOffer(id: string): Promise<{ status: string }> {
  return apiFetch<{ status: string }>(`/api/courier/offers/${encodeURIComponent(id)}/decline`, { method: 'POST' });
}

/**
 * Polls while `enabled`. The mode sets the rate; a failed answer is not retried
 * at once and waits for the slow interval, and nothing is shown for it.
 * Refetches on focus and when the page becomes visible; enabling the query
 * (going online) fetches at once.
 */
export function useCourierOffer(enabled: boolean) {
  return useQuery({
    queryKey: COURIER_OFFER_KEY,
    queryFn: fetchOffer,
    enabled,
    staleTime: 0,
    retry: false,
    refetchInterval: (q) => offerPollMs(q.state.data?.mode),
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchIntervalInBackground: false,
  });
}
