const DRAFT_KEY = 'barrow.courier.kyc.draft';

export type CourierKycDraft = {
  fullName: string;
  nationalIdNumber: string;
  foreignNationalCode: string;
  tier: 'four_wheel' | 'hand_cart' | 'two_wheel' | 'on_foot';
  birthDate?: string;
  guardian?: {
    guardianFullName: string;
    guardianNationalId?: string;
    guardianMobile: string;
    otpVerified: boolean;
    /** When the guardian code was checked. The server accepts it for 30 minutes. */
    otpVerifiedAt?: number;
    letterUrl?: string;
  };
  nationalIdPhotoUrl?: string;
  nationalIdBackUrl?: string;
  birthCertPhotoUrl?: string;
  selfiePhotoUrl?: string;
  livenessVideoUrl?: string;
  vehiclePhotoUrl?: string;
  vehicleNotes?: string;
  nationalIdFileName?: string;
  selfieFileName?: string;
  livenessFileName?: string;
};

export function loadCourierKycDraft(): CourierKycDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as CourierKycDraft;
  } catch {
    return null;
  }
}

export function saveCourierKycDraft(partial: Partial<CourierKycDraft>) {
  const prev = loadCourierKycDraft() ?? {
    fullName: '',
    nationalIdNumber: '',
    foreignNationalCode: '',
    tier: 'two_wheel' as const,
  };
  const next = { ...prev, ...partial };
  sessionStorage.setItem(DRAFT_KEY, JSON.stringify(next));
  return next;
}

export function clearCourierKycDraft() {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    /* storage blocked */
  }
}

/** Iranian national ID checksum (کد ملی). */
export function isValidIranianNationalId(code: string): boolean {
  if (!/^\d{10}$/.test(code)) return false;
  if (/^(\d)\1{9}$/.test(code)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(code[i]) * (10 - i);
  const r = sum % 11;
  const check = Number(code[9]);
  return r < 2 ? check === r : check === 11 - r;
}

export function courierPostLoginPath(
  courier: { kycStatus?: string; hasDocuments?: boolean; submitted?: boolean } | null | undefined,
): string {
  if (!courier) return '/courier/register/kyc';
  if (courier.kycStatus === 'approved') return '/courier';
  if (courier.kycStatus === 'rejected') return '/courier/kyc/rejected';
  // Never sent: back into registration, which opens at the step that is missing.
  if (courier.kycStatus === 'pending' && courier.submitted === false) return '/courier/register/kyc';
  if (courier.kycStatus === 'pending' || courier.kycStatus === 'needs_in_person_review') {
    // Temporary launch policy: pending couriers may use the dashboard.
    return '/courier';
  }
  return '/courier/register/kyc';
}

/**
 * The guardian step also survives a new sign-in: it is kept on the device under the
 * courier's own number until the registration is sent. The server stores it only then.
 */
const guardianKey = (ownPhone: string) => `barrow.courier.guardian.${ownPhone}`;

export function loadGuardianDraft(ownPhone?: string | null): CourierKycDraft['guardian'] {
  if (typeof window === 'undefined' || !ownPhone) return undefined;
  try {
    return JSON.parse(localStorage.getItem(guardianKey(ownPhone)) ?? 'null') ?? undefined;
  } catch {
    return undefined;
  }
}

export function saveGuardianDraft(ownPhone: string, guardian: CourierKycDraft['guardian']) {
  localStorage.setItem(guardianKey(ownPhone), JSON.stringify(guardian));
}

export function clearGuardianDraft(ownPhone?: string | null) {
  if (ownPhone) localStorage.removeItem(guardianKey(ownPhone));
}
