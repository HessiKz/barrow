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
  sessionStorage.removeItem(DRAFT_KEY);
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

export function courierPostLoginPath(courier: { kycStatus?: string; hasDocuments?: boolean } | null | undefined): string {
  if (!courier) return '/courier/register/kyc';
  if (courier.kycStatus === 'approved') return '/courier';
  if (courier.kycStatus === 'rejected') return '/courier/kyc/rejected';
  if (courier.kycStatus === 'pending' || courier.kycStatus === 'needs_in_person_review') {
    // Temporary launch policy: pending couriers may use the dashboard.
    return '/courier';
  }
  return '/courier/register/kyc';
}
