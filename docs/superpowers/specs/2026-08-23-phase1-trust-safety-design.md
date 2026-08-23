# Phase 1 — Trust & Safety Foundation: Design

**Date:** 2026-08-23
**Status:** Approved by product owner
**Scope:** Admin KYC approval flow · Under-18 guardian registration · Referral codes with reward ledger
**Out of scope (later phases):** wallet top-up & 200k gate (Phase 2), cargo photo evidence + mandatory tracking + admin live map (Phase 3), courier↔customer chat + Snapp-style one-by-one dispatch (Phase 4)

## Context

Barrow/Papeyk is an Iranian pedestrian-courier marketplace (Go chi API + pgx/PostGIS, Next.js 15 RTL web). Current gaps this phase closes:

- KYC approval exists in the schema (`kyc_status` enum incl. `approved/rejected/needs_in_person_review`) but no API can transition it — `db.UpdateKYCStatus` is dead code, and order acceptance historically bypassed the pending check.
- No age collection at registration; no concept of guardians.
- No referral mechanism.
- `/admin/kyc` page is a stub without real review tooling.

## Product decisions (locked with owner)

| Decision | Outcome |
|---|---|
| Minor policy | Under-18 couriers allowed **from age 15** with full guardian verification; below 15 rejected outright |
| Guardian consent | Parent's own phone receives SMS OTP (Kavenegar) + parent accepts responsibility declaration; optional upload of handwritten signed consent letter |
| Bank account for minors | Recorded under a parent's name during guardian flow; true bank-name verification is out of MVP scope (admin visually verifies during review) |
| Referral reward | Split trigger: partial on activation, remainder on invitee's first completed delivery |
| Amounts | Admin-configurable via settings; defaults: inviter 50,000 T / invitee 30,000 T, split 40% activation / 60% first delivery |
| Minor flow placement | Conditional steps inside the existing courier registration wizard |
| Referral data model | FK on users + dedicated rewards ledger table |

## 1. Admin KYC Approval Flow

### Backend (apps/api)

Migration (new `00X_kyc_review.up.sql`) adds to `courier_profiles`:

```sql
rejection_reason TEXT,
reviewed_at TIMESTAMPTZ,
reviewed_by UUID REFERENCES users(id)
```

New endpoints (role=admin enforced):

- `GET /api/admin/kyc?status=pending|approved|rejected&cursor=…` — paginated queue; each row includes identity fields, tier, document URLs, computed national-ID checksum validity, guardian payload when `birth_date` implies minor, and referral inviter name.
- `POST /api/admin/kyc/{userId}/decision` — body `{decision: "approved"|"rejected"|"needs_in_person_review", reason?: string}`. Rejection requires non-empty reason. Writes `kyc_status`, `rejection_reason`, `reviewed_at`, `reviewed_by`. Creates a notification row for the courier (wires up existing notification infra).

Enforcement restored:

- `AcceptOrder` (`internal/db/orders.go`) re-checks `courier_profiles.kyc_status = 'approved'` before atomic accept; returns `403 kyc_not_approved` otherwise.
- `UpdateKYCStatus` db helper extended with reason/reviewer params (no longer dead).

Courier side:

- `/courier/kyc/rejected` displays `rejection_reason`; "edit and resubmit" resets profile to `pending` on submit (existing submit endpoint reused).

### Admin UI (/admin/kyc)

Review console replacing the stub:

- Left: queue list with animated skeleton loaders while fetching; staggered entrance; status filter tabs; pulsing badge on sidebar nav item showing pending count.
- Right/detail: split panel — document gallery (national ID image, selfie, liveness `<video>` player, consent letter if present) with zoom-on-click; identity data card including checksum-validation chip; guardian section rendered only for minors with red «زیر ۱۸ سال» badge; sticky bottom action bar: approve / reject / needs-in-person.
- Reject opens slide-in dialog requiring reason; success shows animated checkmark then removes item from queue with layout animation.
- Zoomable images reuse existing dialog component.

## 2. Under-18 Guardian Registration

### Wizard flow (inline branch)

Existing `CourierRegisterShell` stepper (identity → documents → terms) becomes dynamic:

1. Identity step gains **Jalali birth-date picker** (`jalaali-js` already in deps).
2. Age computed client-side and re-verified server-side:
   - `< 15` → friendly full-screen rejection («ثبت‌نام سفیران زیر ۱۵ سال امکان‌پذیر نیست») with support link; wizard blocked.
   - `15–17` → wizard inserts **Guardian step** after Identity (animated insert: stepper grows, new step slides in).
   - `≥ 18` → unchanged.

### Guardian step collects

- Parent full name, parent national ID (same 10-digit checksum validator as courier ID), relationship (`پدر` / `مادر` / `سرپرست قانونی`).
- Parent mobile → «تایید شماره والد»: sends real OTP via Kavenegar with new purpose `guardian_consent` (rate-limited like login OTP). Parent must be physically present to read the code.
- On OTP success the responsibility declaration is recorded: text states all legal responsibility lies with the parent/guardian; we store acceptance timestamp + request IP alongside `otp_verified_at`.
- Optional photo upload of handwritten signed consent letter (same base64/multipart pipeline as KYC docs, same storage service).
- Bank payout account (card or IBAN) entered under the parent's name.

Draft state persists in existing `kyc-draft` store (extended with guardian object).

### Data model

New table:

```sql
CREATE TABLE guardian_consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  courier_user_id UUID NOT NULL UNIQUE REFERENCES users(id),
  guardian_name TEXT NOT NULL,
  guardian_national_id VARCHAR(10) NOT NULL,
  guardian_phone VARCHAR(11) NOT NULL,
  relationship TEXT NOT NULL CHECK (relationship IN ('father','mother','legal_guardian')),
  consent_letter_url TEXT,
  otp_verified_at TIMESTAMPTZ NOT NULL,
  declaration_accepted_at TIMESTAMPTZ NOT NULL,
  declaration_ip INET,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

`courier_profiles` gains `birth_date DATE` (nullable at rest for legacy rows; required by the app — see rollout notes). KYC submit payload extends with guardian object (zod schema in `@barrow/types`: `kycSubmitSchema` gains conditional refinement — required when age < 18). Admin console renders guardian section for minors.

## 3. Referral Codes

### Data model

```sql
ALTER TABLE users ADD COLUMN referral_code VARCHAR(16) UNIQUE;
ALTER TABLE users ADD COLUMN referred_by UUID REFERENCES users(id);

CREATE TABLE app_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE referral_rewards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inviter_id UUID NOT NULL REFERENCES users(id),
  invitee_id UUID NOT NULL REFERENCES users(id),
  recipient_id UUID NOT NULL REFERENCES users(id), -- either party can be paid
  trigger TEXT NOT NULL CHECK (trigger IN ('activation','first_delivery')),
  amount_toman BIGINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','unlocked','paid')),
  unlocked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (invitee_id, recipient_id, trigger)
);
```

Per invited user, up to 4 ledger rows are created at signup (2 triggers × 2 recipients), each snapshotted from settings at that moment: inviter activation share, inviter first-delivery remainder, invitee activation share, invitee first-delivery remainder.

- Backfill: unique `referral_code` generated for all existing users (crypto-random `PB-XXXXXX`, collision retry).
- Settings keys seeded: `referral.inviter_total_toman=50000`, `referral.invitee_total_toman=30000`, `referral.activation_share=0.4`.
- On registration with valid code: create both ledger rows as `pending` with amounts snapshotted from settings (activation share and remainder rows).

### Triggers (server-side)

- **Activation:** invited user activates — courier: admin KYC approval transaction also unlocks the `activation` rows; customer: profile-completion endpoint does the same. Both recipient rows (inviter's and invitee's) flip together.
- **First completed delivery:** the first time an invited user has any order reach `delivered` with them as the customer or the courier (whichever happens first), the two `first_delivery` rows unlock; `unlocked_at` set.
- Rewards remain `unlocked` until Phase 2 wallets exist to pay them (`paid` status reserved). No money movement in this phase.

### UX

- Optional «کد معرف» input on customer `/register` and courier identity step. Debounced live validation against `GET /api/referral/check?code=`; valid code shows inviter's first name with a small accent-colored confirmation micro-animation; invalid shows inline error. Code stored in form draft and sent with registration payload.
- Admin: new **Referrals** page — top-inviter leaderboard (cards with count tick-up animation), rewards ledger table with status filter chips.

### Endpoints

- `GET /api/referral/check?code=` (public, rate-limited) → `{valid, firstName?}`.
- Registration payloads (`otp/verify` for customers, KYC submit for couriers) accept optional `referralCode`; server resolves to `referred_by` idempotently (ignored if user already has one).
- `GET /api/admin/referrals/stats`, `GET /api/admin/referrals/ledger?status=` (admin).
- `PUT /api/admin/settings` (admin) for reward settings.

## 4. Design System & Animations (cross-cutting)

Theme compliance mandatory: cream/ink/accent tokens from `@barrow/config`, Vazirmatn, RTL layouts, existing shadcn-style components. Animation stack = existing GSAP + Tailwind transitions/CSS keyframes. **No new dependencies.**

- Wizard: slide transitions between steps; animated progress stepper that grows when guardian branch appears; accent focus rings.
- KYC console: skeletons, hover-lift cards, staggered list entrances, pulsing pending badges, animated status chips.
- Feedback: existing toast for confirmations; animated success checkmark on approve/reject; subtle button spring (`active:scale-[0.98]`).
- Numbers (pending counts, leaderboard): tick-up animation.

## Error handling

- All new endpoints follow existing `writeJSON`/`writeErr` patterns; explicit Persian error messages surfaced by existing toast.
- Guardian OTP shares the login rate-limit store semantics (3/hour/phone).
- Referral code resolution failures never block registration (field is optional; worst case code silently ignored with inline warning).

## Testing

- Go: unit tests for national-ID checksum, age computation, referral snapshot/unlock logic, KYC decision authorization (non-admin → 403, bad decision enum → 400). Accept-order KYC gate test.
- Vitest (`packages/types`): extended `kycSubmitSchema` tests (minor requires guardian, adult rejects guardian-only edge cases), birth-date/age util.
- Playwright e2e: admin approves a seeded pending courier; minor registration happy path with guardian OTP mocked; referral code entry shows inviter name.

## Rollout notes

- Migration is additive; no destructive column changes.
- `courier_profiles.birth_date` is added **nullable** so existing rows survive the migration. The application enforces it: new KYC submits always include it, and the admin console flags any legacy profile missing a birth date with a «تاریخ تولد ثبت نشده» warning plus an inline admin edit field (which also sets `needs_in_person_review` if the computed age is under 18 and no guardian consent exists).
