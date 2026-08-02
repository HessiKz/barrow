# Technical Specification: Piade Bar (پیاده بار)

## Pedestrian Courier Marketplace — Detailed Build Plan

---

## 1. Technology Stack

### Frontend
- **Framework**: Next.js 15 (App Router) with TypeScript
- **Styling**: Tailwind CSS v4 + shadcn/ui component library
- **RTL**: Full RTL layout via `dir="rtl"` + Tailwind RTL plugins
- **PWA**: Serwist (modern Service Worker toolkit for Next.js) for offline support, installable PWA
- **Maps**: Leaflet + Neshan map tiles / Neshan JS SDK
- **Forms**: React Hook Form + Zod validation (Persian error messages)
- **State**: Zustand for client state, React Query (TanStack Query) for server state caching
- **Icons**: Lucide React + custom SVG icons
- **Fonts**: Vazirmatn (Persian web font, variable weight)

### Backend / Infrastructure
- **BaaS**: Supabase (PostgreSQL + Auth + Realtime + Storage)
- **Database**: PostgreSQL (managed by Supabase, accessed via Prisma or Supabase JS client)
- **Auth**: Custom OTP flow via Kavenegar SMS (Supabase Auth phone requires Twilio; we implement OTP ourselves and store sessions in Supabase)
- **Realtime**: Supabase Realtime channels for live location streaming
- **File Storage**: Supabase Storage buckets for KYC documents (ID photos, selfies, videos)
- **Row Level Security**: Supabase RLS policies for all tables

### Third-Party Integrations
- **SMS OTP**: Kavenegar API (Iranian SMS gateway, pattern-based templates)
- **Maps & Routing**: Neshan Map API (Iranian provider)
  - `GET /v2/search` — address autocomplete
  - `GET /v2/direction` (walking mode) — pedestrian route + distance
  - Map tiles: `https://api.neshan.org/v1/static` or live tiles
- **Payment**: ZarinPal gateway (or IDPay as fallback)
  - `POST /pg/rest/WebGate/PaymentRequest.json`
  - `POST /pg/rest/WebGate/PaymentVerification.json`

### DevOps / Tooling
- **Version Control**: Git (already initialized)
- **Package Manager**: pnpm (monorepo workspaces)
- **Linting**: ESLint + Prettier
- **Testing**: Vitest (unit), Playwright (E2E)
- **CI/CD**: GitHub Actions (lint, typecheck, test, build)
- **Deployment**: Vercel (frontend) + Supabase (backend) — both have free tiers

---

## 2. Monorepo Structure

```
papeyk/
├── apps/
│   ├── web/                    # Next.js app (customer + courier + admin)
│   │   ├── src/
│   │   │   ├── app/
│   │   │   │   ├── (auth)/     # Login/register shared layout
│   │   │   │   │   ├── login/
│   │   │   │   │   └── register/
│   │   │   │   ├── customer/   # Customer role routes
│   │   │   │   │   ├── dashboard/
│   │   │   │   │   ├── order/
│   │   │   │   │   │   ├── new/       # Create order flow
│   │   │   │   │   │   └── [id]/      # Order tracking
│   │   │   │   │   ├── payments/
│   │   │   │   │   ├── support/
│   │   │   │   │   └── settings/
│   │   │   │   ├── courier/    # Courier role routes
│   │   │   │   │   ├── dashboard/
│   │   │   │   │   ├── orders/       # Available + active orders
│   │   │   │   │   ├── earnings/
│   │   │   │   │   ├── support/
│   │   │   │   │   └── settings/
│   │   │   │   ├── admin/       # Admin role routes
│   │   │   │   │   ├── dashboard/
│   │   │   │   │   ├── pricing/
│   │   │   │   │   ├── couriers/     # Approval queue
│   │   │   │   │   ├── orders/
│   │   │   │   │   ├── payments/
│   │   │   │   │   ├── notifications/
│   │   │   │   │   ├── terms/
│   │   │   │   │   ├── tickets/
│   │   │   │   │   └── analytics/
│   │   │   │   └── layout.tsx
│   │   │   ├── components/
│   │   │   │   ├── ui/         # shadcn/ui base components
│ │   │   │   ├── customer/     # Customer-specific components
│   │   │   ├── courier/        # Courier-specific components
│   │   │   ├── admin/          # Admin-specific components
│   │   │   ├── shared/         # Shared (map, notifications, etc.)
│   │   │   └── layouts/        # Role-based layout shells
│   │   │   ├── lib/
│   │   │   │   ├── supabase/    # Supabase client + helpers
│ │   │   │   ├── sms/          # Kavenegar integration
│   │   │   │   ├── maps/        # Neshan API integration
│   │   │   │   ├── payment/     # ZarinPal integration
│ │   │   │   ├── pricing/      # Pricing engine
│   │   │   │   ├── otp/        # OTP generation + verification
│   │   │   │   └── utils/      # Shared utilities
│   │   │   ├── hooks/          # React hooks
│   │   │   ├── stores/         # Zustand stores
│   │   │   ├── types/          # TypeScript types
│   │   │   └── styles/         # Global styles, theme
│   │   ├── public/             # PWA manifest, icons, sw
│   │   ├── supabase/
│   │   │   ├── migrations/     # SQL migrations
│   │   │   └── policies.sql   # RLS policies
│   │   ├── tests/             # E2E (Playwright)
│   │   └── package.json
│   └── api/                    # (Optional) Edge functions / API routes
│       ├── src/
│       │   ├── routes/
│       │   │   ├── otp/        # OTP request + verify endpoints
│       │   │   ├── payment/    # ZarinPal callback handlers
│       │   │   ├── sms/       # SMS webhook handler
│       │   │   └── webhooks/
│       │   └── lib/
│       └── package.json
├── packages/
│   ├── database/               # Shared database types + Prisma schema
│   │   ├── schema.prisma
│   │   ├── src/
│   │   │   ├── generated/
│   │   │   └── index.ts
│   │   └── package.json
│   ├── ui/                     # Shared design system / theme
│   │   ├── src/
│   │   │   ├── theme.ts        # Color palette, spacing, fonts
│   │   │   ├── tokens/
│   │   │   └── components/
│   │   └── package.json
│   ├── config/                 # Shared ESLint, TS, Tailwind configs
│   └── types/                  # Shared TypeScript types
├── .github/
│   └── workflows/
├── .gitignore
├── pnpm-workspace.yaml
├── package.json
└── README.md
```

---

## 3. Database Schema (PostgreSQL via Supabase)

### 3.1 `users`
| Column | Type | Notes |
|--------|------|-------|
| id | UUID PK | Supabase auth.users.id |
| phone | VARCHAR(11) UNIQUE | Iranian mobile: 09xxxxxxxxx |
| role | ENUM('customer','courier','admin') | |
| full_name | VARCHAR(100) | |
| is_active | BOOLEAN DEFAULT true | |
| phone_verified | BOOLEAN DEFAULT false | OTP verified |
| created_at | TIMESTAMPTZ DEFAULT now() | |

### 3.2 `courier_profiles`
| Column | Type | Notes |
|--------|------|-------|
| id | UUID PK | |
| user_id | UUID FK → users.id | UNIQUE |
| tier | ENUM('four_wheel','two_wheel','on_foot') | |
| national_id_photo_url | TEXT | Supabase Storage URL |
| selfie_photo_url | TEXT | |
| liveness_video_url | TEXT NULL | Optional video |
| national_id_number | VARCHAR(10) | کد ملی |
| foreign_national_code | VARCHAR NULL | کد اتباع (for non-citizens) |
| kyc_status | ENUM('pending','approved','rejected','needs_in_person_review') | DEFAULT 'pending' |
| in_person_verified | BOOLEAN DEFAULT false | Admin flag |
| approved_by | UUID FK → users.id NULL | Admin who approved |
| approved_at | TIMESTAMPTZ NULL | |
| rejection_reason | TEXT NULL | |
| is_online | BOOLEAN DEFAULT false | Courier availability toggle |
| current_location | GEOGRAPHY(POINT) NULL | PostGIS for proximity queries |
| total_trips | INT DEFAULT 0 | Denormalized for analytics |
| rating | DECIMAL(3,2) NULL | Average rating |
| created_at | TIMESTAMPTZ DEFAULT now() | |
| updated_at | TIMESTAMPTZ DEFAULT now() | |

### 3.3 `pricing_rules`
| Column | Type | Notes |
|--------|------|-------|
| id | UUID PK | |
| tier | ENUM('four_wheel','two_wheel','on_foot') | |
| base_fee | DECIMAL(10,0) | Base fare in Tomans |
| per_km_rate | DECIMAL(10,0) | Per-kilometer rate in Tomans |
| min_fee | DECIMAL(10,0) NULL | Minimum total price |
| weight_surcharge_threshold | DECIMAL(5,1) NULL | kg above which surcharge applies |
| weight_surcharge_per_kg | DECIMAL(10,0) NULL | Extra per kg above threshold |
| effective_date | TIMESTAMPTZ DEFAULT now() | When this rule becomes active |
| is_active | BOOLEAN DEFAULT true | |
| set_by_admin_id | UUID FK → users.id | |
| created_at | TIMESTAMPTZ DEFAULT now() | |

**Important**: When admin updates pricing, create a new row (new `effective_date`) and deactivate the old one. Orders placed before the change keep their quoted price.

### 3.4 `commission_rules`
| Column | Type | Notes |
|--------|------|-------|
| id | UUID PK | |
| tier | ENUM('four_wheel','two_wheel','on_foot') | |
| commission_type | ENUM('percentage','flat') | |
| commission_value | DECIMAL(10,0) | % or flat Toman |
| effective_date | TIMESTAMPTZ DEFAULT now() | |
| is_active | BOOLEAN DEFAULT true | |
| set_by_admin_id | UUID FK → users.id | |
| created_at | TIMESTAMPTZ DEFAULT now() | |

### 3.5 `orders`
| Column | Type | Notes |
|--------|------|-------|
| id | UUID PK | |
| order_number | VARCHAR(10) UNIQUE | Human-readable, e.g. PB-100001 |
| customer_id | UUID FK → users.id | |
| courier_id | UUID FK → users.id NULL | NULL until matched |
| tier | ENUM('four_wheel','two_wheel','on_foot') | |
| origin_address | TEXT | |
| origin_lat | DECIMAL(10,7) | |
| origin_lng | DECIMAL(10,7) | |
| destination_address | TEXT | |
| dest_lat | DECIMAL(10,7) | |
| dest_lng | DECIMAL(10,7) | |
| walking_distance_m | INT NULL | Computed via Neshan walking route (meters) |
| parcel_description | TEXT | |
| declared_weight_kg | DECIMAL(5,1) | Customer's estimate |
| quoted_price | DECIMAL(10,0) | Price at order creation |
| final_price | DECIMAL(10,0) NULL | After weight dispute resolution |
| status | ENUM see state machine below | |
| payment_method | ENUM('online','cash') NULL | |
| payment_status | ENUM('pending','paid','failed','refunded') | DEFAULT 'pending' |
| payment_ref_id | VARCHAR NULL | Gateway transaction ID |
| pricing_rule_id | UUID FK → pricing_rules.id | Snapshot of rule used |
| commission_rule_id | UUID FK → commission_rules.id | Snapshot of commission rule |
| commission_amount | DECIMAL(10,0) NULL | Computed at completion |
| courier_payout | DECIMAL(10,0) NULL | final_price - commission |
| matched_at | TIMESTAMPTZ NULL | |
| picked_up_at | TIMESTAMPTZ NULL | |
| delivered_at | TIMESTAMPTZ NULL | |
| cancelled_at | TIMESTAMPTZ NULL | |
| cancellation_reason | TEXT NULL | |
| created_at | TIMESTAMPTZ DEFAULT now() | |
| updated_at | TIMESTAMPTZ DEFAULT now() | |

### 3.6 Order Status State Machine
```
placed ──→ matched ──→ picked_up ──→ in_transit ──→ delivered ──→ paid/closed
  │           │            │
  │           │            └──→ weight_dispute_pending ──→ in_transit (approved)
  │           │                                      └──→ cancelled (declined)
  │           └──→ cancelled
  └──→ cancelled
```

Status enum: `placed, matched, picked_up, weight_dispute_pending, in_transit, delivered, paid, closed, cancelled`

### 3.7 `weight_disputes`
| Column | Type | Notes |
|--------|------|-------|
| id | UUID PK | |
| order_id | UUID FK → orders.id UNIQUE | One dispute per order max |
| original_weight_kg | DECIMAL(5,1) | From order |
| flagged_weight_kg | DECIMAL(5,1) | Courier's assessment |
| original_price | DECIMAL(10,0) | |
| revised_price | DECIMAL(10,0) | Based on flagged weight |
| customer_decision | ENUM('pending','approved','declined') DEFAULT 'pending' | |
| decided_at | TIMESTAMPTZ NULL | |
| flagged_by | UUID FK → users.id | Courier |
| created_at | TIMESTAMPTZ DEFAULT now() | |

### 3.8 `courier_locations` (real-time)
| Column | Type | Notes |
|--------|------|-------|
| id | UUID PK | |
| courier_id | UUID FK → users.id | |
| order_id | UUID FK → orders.id NULL | Associated active order |
| lat | DECIMAL(10,7) | |
| lng | DECIMAL(10,7) | |
| heading | DECIMAL(5,2) NULL | Direction in degrees |
| speed | DECIMAL(5,2) NULL | m/s |
| accuracy | DECIMAL(8,2) NULL | GPS accuracy in meters |
| battery_level | INT NULL | For admin monitoring |
| recorded_at | TIMESTAMPTZ DEFAULT now() | |

Indexed on `(courier_id, order_id, recorded_at)`. Partition or auto-delete old entries (>24h) via Supabase scheduled function.

### 3.9 `notifications`
| Column | Type | Notes |
|--------|------|-------|
| id | UUID PK | |
| category | ENUM('operational','promotional') | |
| target_audience | ENUM('customers','couriers','all') | |
| title | VARCHAR(200) | |
| message | TEXT | |
| sent_by | UUID FK → users.id | Admin |
| sent_at | TIMESTAMPTZ DEFAULT now() | |

### 3.10 `user_notifications` (per-user delivery log)
| Column | Type | Notes |
|--------|------|-------|
| id | UUID PK | |
| notification_id | UUID FK → notifications.id | |
| user_id | UUID FK → users.id | |
| is_read | BOOLEAN DEFAULT false | |
| read_at | TIMESTAMPTZ NULL | |
| delivered_at | TIMESTAMPTZ DEFAULT now() | |

### 3.11 `support_tickets`
| Column | Type | Notes |
|--------|------|-------|
| id | UUID PK | |
| user_id | UUID FK → users.id | Ticket owner |
| subject | VARCHAR(200) | |
| status | ENUM('open','answered','closed') DEFAULT 'open' | |
| priority | ENUM('low','medium','high') DEFAULT 'medium' | |
| created_at | TIMESTAMPTZ DEFAULT now() | |
| updated_at | TIMESTAMPTZ DEFAULT now() | |

### 3.12 `ticket_messages`
| Column | Type | Notes |
|--------|------|-------|
| id | UUID PK | |
| ticket_id | UUID FK → support_tickets.id | |
| sender_id | UUID FK → users.id | User or admin |
| sender_role | ENUM('user','admin') | |
| message | TEXT | |
| attachment_url | TEXT NULL | |
| created_at | TIMESTAMPTZ DEFAULT now() | |

### 3.13 `terms_versions`
| Column | Type | Notes |
|--------|------|-------|
| id | UUID PK | |
| role | ENUM('customer','courier') | |
| version | VARCHAR(20) | Semantic version, e.g. "1.0" |
| content | TEXT | Full terms text (markdown) |
| is_published | BOOLEAN DEFAULT false | |
| published_at | TIMESTAMPTZ NULL | |
| created_by | UUID FK → users.id | Admin |
| created_at | TIMESTAMPTZ DEFAULT now() | |

### 3.14 `terms_acceptances`
| Column | Type | Notes |
|--------|------|-------|
| id | UUID PK | |
| user_id | UUID FK → users.id | |
| terms_version_id | UUID FK → terms_versions.id | |
| accepted_at | TIMESTAMPTZ DEFAULT now() | |
| IP_address | INET NULL | Audit trail |

### 3.15 `otp_codes`
| Column | Type | Notes |
|--------|------|-------|
| id | UUID PK | |
| phone | VARCHAR(11) | |
| code | VARCHAR(6) | 6-digit OTP |
| purpose | ENUM('registration','login') | |
| attempts | INT DEFAULT 0 | Rate limiting |
| expires_at | TIMESTAMPTZ | now() + 2 minutes |
| consumed | BOOLEAN DEFAULT false | |
| created_at | TIMESTAMPTZ DEFAULT now() | |

### 3.16 `wallets`
| Column | Type | Notes |
|--------|------|-------|
| id | UUID PK | |
| user_id | UUID FK → users.id UNIQUE | |
| balance | DECIMAL(12,0) DEFAULT 0 | In Tomans |
| created_at | TIMESTAMPTZ DEFAULT now() | |

### 3.17 `wallet_transactions`
| Column | Type | Notes |
|--------|------|-------|
| id | UUID PK | |
| wallet_id | UUID FK → wallets.id | |
| type | ENUM('credit','debit') | |
| amount | DECIMAL(12,0) | Tomans |
| description | VARCHAR(200) | |
| order_id | UUID FK → orders.id NULL | Related order |
| reference_id | VARCHAR NULL | Payment gateway ref |
| created_at | TIMESTAMPTZ DEFAULT now() | |

---

## 4. Row Level Security (RLS) Policies — Key Principles

- **Users**: can SELECT/UPDATE their own row only (`auth.uid() = id`)
- **Courier profiles**: courier can SELECT own + UPDATE location/online status; admin can SELECT/UPDATE all
- **Orders**: customer can SELECT own orders; courier can SELECT assigned orders + UPDATE status; admin can SELECT/UPDATE all
- **Pricing/commission rules**: admin only (SELECT for all users to read current rules for quoting)
- **KYC documents**: courier can INSERT own; admin can SELECT all
- **Notifications**: users can SELECT their own `user_notifications`; admin can INSERT/SELECT all
- **Support tickets**: user can SELECT/INSERT own tickets; admin can SELECT/UPDATE all
- **Terms**: all users can SELECT published terms; admin can INSERT/UPDATE
- **OTP codes**: only server-side (service role) can access; no client RLS needed

---

## 5. API / Service Layer Design

### 5.1 OTP Flow
```
POST /api/otp/request
  Body: { phone: "09xxxxxxxxx", purpose: "registration" | "login" }
  → Check if user exists (for login) or doesn't exist (for registration)
  → Generate 6-digit code, store in otp_codes with 2-min expiry
  → Send via Kavenegar API
  → Return { success: true }

POST /api/otp/verify
  Body: { phone, code, purpose, name?, role? }
  → Validate code (not expired, not consumed, attempts < 5)
  → If valid: create/update user session, mark phone_verified
  → If registration: create user record + courier_profile if role=courier
  → Return { session_token, user }
```

### 5.2 Pricing Engine
```typescript
function calculatePrice(params: {
  tier: CourierTier;
  distanceMeters: number;
  declaredWeightKg: number;
  pricingRule: PricingRule;
}): { baseFee: number; distanceFee: number; weightSurcharge: number; total: number } {
  const baseFee = pricingRule.baseFee;
  const distanceFee = Math.ceil(params.distanceMeters / 1000) * pricingRule.per_km_rate;
  let weightSurcharge = 0;
  if (pricingRule.weight_surcharge_threshold && params.declaredWeightKg > pricingRule.weight_surcharge_threshold) {
    const excessKg = params.declaredWeightKg - pricingRule.weight_surcharge_threshold;
    weightSurcharge = Math.ceil(excessKg) * pricingRule.weight_surcharge_per_kg;
  }
  const total = baseFee + distanceFee + weightSurcharge;
  return { baseFee, distanceFee, weightSurcharge, total: Math.max(total, pricingRule.min_fee ?? 0) };
}
```

### 5.3 Neshan Walking Route
```
GET https://api.neshan.org/v2/direction?origin=lat,lng&destination=lat,lng&type=foot
Headers: { Api-Key: NESHAN_API_KEY }
→ Response: { routes: [{ legs: [{ distance: { value: meters } }] }] }
→ Extract walking distance in meters
```

### 5.4 ZarinPal Payment Flow
```
1. Customer selects "online payment" → POST /api/payment/request
   → Create payment record (status: pending)
   → Call ZarinPal PaymentRequest (amount, callback_url, description)
   → Redirect user to ZarinPal gateway URL

2. User pays → ZarinPal redirects to callback URL with Authority param
   → POST /api/payment/verify
   → Call ZarinPal PaymentVerification (authority, amount)
   → If success: update order.payment_status = 'paid', create wallet_transaction
   → Redirect user to order confirmation page
```

### 5.5 Real-time Location Tracking
```
Courier app (active order):
  → navigator.geolocation.watchPosition() every 5-10 seconds
  → POST /api/courier/location { lat, lng, heading, speed, accuracy, battery }
  → Server inserts into courier_locations table
  → Supabase Realtime: customer + admin subscribe to courier_locations channel
    filtered by order_id → updates map marker in real-time

Customer app:
  → Subscribe to Supabase Realtime channel: courier_locations:order_id=xxx
  → On UPDATE/INSERT: move courier marker on Leaflet map
```

---

## 6. Brand & Design System

### 6.1 Color Palette
```css
:root {
  /* Primary brand: light cream / warm off-white */
  --cream-50:  #FDFCF8;   /* Lightest cream — backgrounds */
  --cream-100: #FAF6EC;   /* Card backgrounds */
  --cream-200: #F5EFD9;   /* Subtle highlights */
  --cream-300: #EDE3C4;   /* Borders, dividers */
  --cream-400: #D9C99E;   /* Muted accents */

  /* Dark text on cream */
  --ink-900: #2C2418;     /* Primary text — warm dark brown */
  --ink-700: #4A3F2E;     /* Secondary text */
  --ink-500: #7A6E54;     /* Tertiary/placeholder */

  /* Accent: warm amber (for CTAs, brand accent) */
  --accent-600: #C8862E;  /* Primary action */
  --accent-500: #D99B42;
  --accent-400: #E8B265;

  /* Status colors */
  --success: #4A7C59;     /* Muted green */
  --warning: #C49422;     /* Amber */
  --danger:  #A04545;     /* Muted red */
  --info:    #5B7B9A;     /* Muted blue */
}
```

### 6.2 Typography
- **Font**: Vazirmatn (variable, 100–900 weights)
- **Base size**: 16px (1rem), scales up for Persian readability
- **Headings**: 1.25rem – 2rem
- **Body**: 1rem – 1.125rem
- **Small/captions**: 0.875rem

### 6.3 Layout
- RTL: `dir="rtl"` on `<html>`
- All Tailwind logical properties (ps-, pe-, ms-, me-) for RTL-aware spacing
- Max content width: 1280px (desktop), full width mobile
- Sidebar navigation on desktop (admin), bottom nav on mobile (customer/courier)

### 6.4 Logo
- To be designed in Phase 1: a minimalist mark representing pedestrian delivery (foot + package motif)
- Primary logo on cream background
- Monochrome variants for different contexts

---

## 7. PWA Configuration
- `manifest.json` with:
  - `dir: "rtl"`, `lang: "fa"`
  - `theme_color: "#FAF6EC"` (cream-100)
  - `background_color: "#FDFCF8"` (cream-50)
  - App icons (192x192, 512x512, maskable)
  - `display: "standalone"`
- Service Worker: background sync for offline order queue, cached pages
- Installable on mobile home screen

---

## 8. Security Considerations

- **OTP rate limiting**: max 5 attempts per code, max 3 OTP requests per phone per hour
- **API key management**: all third-party keys in environment variables, never exposed to client
- **RLS**: all database access protected by Supabase RLS policies
- **KYC document security**: private storage bucket, signed URLs with expiry
- **Payment verification**: server-side verification with ZarinPal, never trust client
- **Input validation**: Zod schemas on all form inputs and API endpoints
- **XSS/CSRF**: Next.js built-in protections + Content Security Policy headers
- **Phone number validation**: Iranian format (09 followed by 9 digits)

---

## 9. Testing Strategy

### Unit Tests (Vitest)
- Pricing engine calculation (all tiers, surcharges, edge cases)
- OTP generation + validation logic
- Distance/weight validation
- Commission calculation
- Order state machine transitions

### Integration Tests
- Supabase queries with RLS policies
- Kavenegar SMS sending (mocked)
- ZarinPal payment flow (mocked gateway)
- Neshan API calls (mocked)

### E2E Tests (Playwright)
- Customer registration → order creation → tracking
- Courier registration → KYC → order acceptance
- Admin: pricing update → courier approval
- Weight dispute flow end-to-end
- Payment flow (online + cash)

---

## 10. Implementation Phases (Detailed)

### Phase 1: Foundation & Brand Identity (Steps 1–4)

**Step 1**: Project scaffolding — monorepo setup, Next.js app, Tailwind + RTL, Supabase connection, environment config, PWA manifest, .gitignore.

**Step 2**: Brand identity — design system (color palette, typography, spacing), shadcn/ui installation and theme configuration, base layout components (header, footer, navigation), logo placeholder.

**Step 3**: Database schema — all Supabase migrations (17 tables above), initial seed data (default pricing rules, commission rules, initial admin user), PostGIS extension for location queries.

**Step 4**: Authentication foundation — OTP service (Kavenegar integration), OTP request/verify API routes, session management, auth context/provider, login + register pages (phone entry → OTP → verified), role-based routing guards.

### Phase 2: Core Features (Steps 5–9)

**Step 5**: Customer registration & dashboard — customer registration flow (phone + OTP), terms acceptance, customer dashboard layout with order history, settings page, wallet display.

**Step 6**: Courier registration & KYC — courier registration flow (phone + OTP + KYC form), ID photo upload (Supabase Storage), selfie/video upload, tier selection, terms acceptance, courier profile page.

**Step 7**: Admin courier approval — admin approval queue UI, review KYC documents (image viewer), approve/reject/flag-for-in-person-review actions, in-person-verified toggle, courier status management.

**Step 8**: Order creation & pricing engine — Neshan map integration (address autocomplete, map display, walking route calculation), pricing engine implementation, customer order creation flow (tier selection → origin/destination on map → parcel details + weight → price quote → confirm), order number generation, order record creation.

**Step 9**: Weight dispute & payment — courier weight discrepancy flagging UI, customer re-confirmation prompt (in-app notification + revised price), approve/decline flow, ZarinPal payment integration (online), cash payment option, payment status tracking, admin payment reconciliation view.

### Phase 3: Matching & Real-time (Steps 10–11)

**Step 10**: Matching system — order matching queue, auto-assign nearest courier (PostGIS proximity query by tier), courier-choice mode (available orders list for couriers), matching state transitions, courier availability toggle, order notification to matched courier.

**Step 11**: Real-time tracking — courier live location sharing (geolocation API + Supabase Realtime), customer live tracking map (courier position marker, route line), admin live order map, order status real-time updates, push notifications (web push API) for status changes.

### Phase 4: Dashboards & Platform Features (Steps 12–16)

**Step 12**: Admin pricing & commission management — pricing rules CRUD (per tier, with effective dates), commission rules CRUD, pricing history view, rule activation/deactivation.

**Step 13**: Admin order monitoring & analytics — all orders table (filterable by status/date/tier), live map of active couriers/orders, weight dispute overview, analytics dashboard (revenue, trip counts, active users, courier performance charts).

**Step 14**: Customer dashboard — payment history, wallet top-up (online payment), order history with details, active order tracking, notification center.

**Step 15**: Courier dashboard — earnings overview (completed trips, commission deducted, payout balance), trip history, availability toggle, rating display, profile/settings.

**Step 16**: Notifications, support & terms — broadcast notification system (admin → customers/couriers/all, promotional vs operational), in-app notification center, support ticket system (create ticket, message thread, admin response), support phone number display, terms & conditions management (versioned, publish, history), user terms acceptance flow.

### Phase 5: QA & Launch Prep (Steps 17–18)

**Step 17**: Testing & security — unit tests (pricing, OTP, state machine, validation), integration tests (Supabase queries, RLS, API routes), E2E tests (full user journeys), security audit (input validation, RLS verification, payment security, OTP rate limiting), performance optimization (code splitting, lazy loading, image optimization).

**Step 18**: Final polish & deployment — UX polish (loading states, error states, empty states, responsive design audit), PWA install testing, RTL audit (all pages), Persian text review (all labels, errors, messages), deployment configuration (Vercel + Supabase production setup), environment variable management, final build verification.

---

## 11. Environment Variables

```env
# Supabase
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...

# Kavenegar SMS
KAVENEGAR_API_KEY=...
KAVENEGAR_SENDER=...

# Neshan Maps
NEXT_PUBLIC_NESHAN_API_KEY=...
NESHAN_API_KEY=...

# ZarinPal Payment
ZARINPAL_MERCHANT_ID=...
ZARINPAL_CALLBACK_URL=https://papeyk.example.com/api/payment/verify

# App
NEXT_PUBLIC_APP_URL=https://papeyk.example.com
NEXT_PUBLIC_SUPPORT_PHONE=021-xxxxxxx

# Web Push (optional)
NEXT_PUBLIC_VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
```

---

## 12. Key Technical Decisions & Rationale

1. **Single Next.js app for all three roles** (not three separate apps): shared components, shared auth, shared design system. Role-based routing via route groups `/(customer)`, `/(courier)`, `/(admin)`.

2. **Custom OTP instead of Supabase phone auth**: Supabase phone auth requires Twilio (not Iranian), so we implement OTP with Kavenegar ourselves. Sessions still stored in Supabase Auth (email/password behind the scenes, or custom JWT).

3. **PostGIS for proximity queries**: Supabase supports PostGIS natively. `courier_profiles.current_location` uses `GEOGRAPHY(POINT)` type, enabling efficient `ST_DWithin()` queries for nearest-courier matching.

4. **Pricing rule versioning**: Instead of updating a row in-place, we create new rows with new `effective_date` and deactivate old ones. This preserves historical pricing for orders already placed.

5. **Serwist for PWA**: Modern, actively maintained SW toolkit for Next.js (replaces deprecated next-pwa).

6. **Leaflet (not Google Maps)**: Open-source, works with custom tile providers (Neshan), no API key needed for basic rendering, excellent RTL support.
