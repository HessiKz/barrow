import { apiFetch, isApiError } from '@/lib/http/api';

export type CourierTierKey = 'four_wheel' | 'hand_cart' | 'two_wheel' | 'on_foot';

/** The fields of GET /api/courier/profile that the courier screens use. */
export type CourierProfile = {
  tier?: CourierTierKey;
  kycStatus?: 'pending' | 'approved' | 'rejected' | 'needs_in_person_review' | string;
  inPersonVerified?: boolean;
  rejectionReason?: string | null;
  registrationComplete?: boolean;
  /** True once the documents were sent for review. */
  submitted?: boolean;
  /** ISO date saved with the identity step. */
  birthDate?: string;
  fullName?: string;
  phone?: string;
  nationalIdNumber?: string | null;
  foreignNationalCode?: string | null;
  nationalIdPhotoUrl?: string | null;
  nationalIdBackUrl?: string | null;
  birthCertPhotoUrl?: string | null;
  selfiePhotoUrl?: string | null;
  livenessVideoUrl?: string | null;
  vehiclePhotoUrl?: string | null;
  vehicleNotes?: string | null;
  totalTrips?: number;
  rating?: number | null;
  createdAt?: string;
  updatedAt?: string;
};

export const COURIER_PROFILE_KEY = ['courier-profile'] as const;

/** Null when the person has no courier profile yet (404). */
export async function getCourierProfile(): Promise<CourierProfile | null> {
  try {
    return await apiFetch<CourierProfile>('/api/courier/profile');
  } catch (e) {
    if (isApiError(e) && e.status === 404) return null;
    throw e;
  }
}

/** Uploaded document URLs the server holds for this courier. */
export function savedDocs(p: CourierProfile | null | undefined) {
  const real = (u?: string | null) => (u && u !== 'draft' ? u : undefined);
  return {
    nationalFront: real(p?.nationalIdPhotoUrl),
    nationalBack: real(p?.nationalIdBackUrl),
    birthCert: real(p?.birthCertPhotoUrl),
    selfie: real(p?.selfiePhotoUrl),
    liveness: real(p?.livenessVideoUrl),
    vehicle: real(p?.vehiclePhotoUrl),
    vehicleNotes: p?.vehicleNotes ?? '',
  };
}

export const TIER_CHOICES: { tier: CourierTierKey; label: string; hint: string }[] = [
  { tier: 'four_wheel', label: 'گاری', hint: 'بار سنگین و حجیم' },
  { tier: 'hand_cart', label: 'چرخ‌دستی', hint: 'بار متوسط، مسیر کوتاه' },
  { tier: 'two_wheel', label: 'دوچرخه', hint: 'بسته سبک، سریع' },
  { tier: 'on_foot', label: 'پیاده', hint: 'بسته کوچک، محله‌ای' },
];

export function tierChoiceLabel(tier?: string | null): string {
  return TIER_CHOICES.find((t) => t.tier === tier)?.label ?? 'پیاده';
}
