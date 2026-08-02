# Auto

## Configuration
- **Artifacts Path**: {@artifacts_path} → `.zenflow/tasks/{task_id}`
- **Technical Spec**: See `spec.md` in this artifacts folder for full architecture, database schema, API design, and tech stack details.

## Agent Instructions

Ask the user questions when anything is unclear or needs their input. This includes:
- Ambiguous or incomplete requirements
- Technical decisions that affect architecture or user experience
- Trade-offs that require business context

Do not make assumptions on important decisions — get clarification first.

**Debug requests, questions, and investigations:** answer or investigate first. Do not create a plan upfront — the user needs an answer, not a plan. A plan may become relevant later once the investigation reveals what needs to change.

**For all other tasks**, before writing any code, assess the scope of the actual change (not the prompt length — a one-sentence prompt can describe a large feature). Scale your approach:

- **Trivial** (typo, config tweak, single obvious change): implement directly, no plan needed.
- **Small** (a few files, clear what to do): write 2–3 sentences in `plan.md` describing what and why, then implement. No substeps.
- **Medium** (multiple components, design decisions, edge cases): write a plan in `plan.md` with requirements, affected files, key decisions, verification. Break into 3–5 steps.
- **Large** (new feature, cross-cutting, unclear scope): gather requirements and write a technical spec first (`requirements.md`, `spec.md` in `{@artifacts_path}/`). Then write `plan.md` with concrete steps referencing the spec.

**Skip planning and implement directly when** the task is trivial, or the user explicitly asks to "just do it" / gives a clear direct instruction.

To reflect the actual purpose of the first step, you can rename it to something more relevant (e.g., Planning, Investigation). Do NOT remove meta information like comments for any step.

Rule of thumb for step size: each step = a coherent unit of work (component, endpoint, test suite). Not too granular (single function), not too broad (entire feature). Unit tests are part of each step, not separate.

Update `{@artifacts_path}/plan.md` if it makes sense to have a plan and task has more than 1 big step.

---

## Project: Piade Bar (پیاده بار) — Pedestrian Courier Marketplace

**Full technical specification**: `.zenflow/tasks/hi-65a2/spec.md`

### Tech Stack Summary
- **Frontend**: Next.js 15 (App Router) + TypeScript + Tailwind CSS v4 + shadcn/ui + Vazirmatn font
- **Backend**: Supabase (PostgreSQL + Auth + Realtime + Storage) with PostGIS
- **SMS**: Kavenegar API (Iranian SMS gateway for OTP)
- **Maps**: Neshan Map API (Iranian provider — walking routes, autocomplete, tiles)
- **Payment**: ZarinPal (Iranian payment gateway) + cash option
- **PWA**: Serwist service worker toolkit
- **Testing**: Vitest (unit) + Playwright (E2E)
- **Deploy**: Vercel (frontend) + Supabase (backend)

---

### [ ] Step 1: Project Scaffolding & Monorepo Setup

Set up the pnpm monorepo, Next.js app, Tailwind CSS, and base configuration.

- Initialize pnpm workspace with `apps/web`, `apps/api`, `packages/database`, `packages/ui`, `packages/config`, `packages/types`
- Create Next.js 15 app in `apps/web` with TypeScript, App Router, Tailwind CSS v4
- Install and configure shadcn/ui in `apps/web`
- Set up Vazirmatn Persian font (via next/font or CDN)
- Configure ESLint + Prettier with shared config from `packages/config`
- Create `.gitignore` (node_modules, .next, .env, dist, .turbo, etc.)
- Create base `tsconfig.json` with path aliases (`@/*`, `@packages/*`)
- Set up Supabase project (local dev with `supabase init` + `supabase start`)
- Create `.env.example` with all required environment variables (see spec Section 11)
- Create Supabase client library in `apps/web/src/lib/supabase/` (browser client, server client, service role client)
- **Verification**: `pnpm dev` starts Next.js without errors; Supabase local instance running; shadcn/ui components render

### [ ] Step 2: Brand Identity & Design System

Implement the cream/light color palette, RTL layout, and base UI components.

- Create theme tokens in `packages/ui/src/tokens/` (colors: cream-50 to cream-400, ink-900 to ink-500, accent-400 to accent-600, status colors — see spec Section 6.1)
- Configure Tailwind CSS v4 with custom theme tokens mapped to CSS variables
- Set `dir="rtl"` and `lang="fa"` on root layout
- Configure all shadcn/ui components with cream theme overrides
- Create base layout components:
  - `RootLayout` (RTL, font loading, Supabase provider)
  - `CustomerLayout` (bottom nav on mobile, sidebar on desktop)
  - `CourierLayout` (same adaptive layout)
  - `AdminLayout` (sidebar navigation, wider content area)
- Create shared UI components:
  - `PersianNumber` (converts digits to Persian numerals for display)
  - `TomanPrice` (formats price with تومان suffix)
  - `LoadingSpinner`, `EmptyState`, `ErrorState`
  - `PhoneInput` (Iranian format validation, 09xxxxxxxxx)
  - `OtpInput` (6-digit input with auto-advance)
- Create logo placeholder component (minimalist foot + package motif)
- Create PWA `manifest.json` (RTL, cream theme color, app icons)
- **Verification**: all pages render RTL correctly; cream theme applied; shadcn/ui components themed; Persian font loads

### [ ] Step 3: Database Schema & Migrations

Create all 17 database tables, enums, indexes, and RLS policies in Supabase.

- Enable PostGIS extension (`create extension if not exists postgis;`)
- Create all PostgreSQL enums:
  - `user_role` (customer, courier, admin)
  - `courier_tier` (four_wheel, two_wheel, on_foot)
  - `kyc_status` (pending, approved, rejected, needs_in_person_review)
  - `order_status` (placed, matched, picked_up, weight_dispute_pending, in_transit, delivered, paid, closed, cancelled)
  - `payment_method` (online, cash)
  - `payment_status` (pending, paid, failed, refunded)
  - `notification_category` (operational, promotional)
  - `target_audience` (customers, couriers, all)
  - `ticket_status` (open, answered, closed)
  - `commission_type` (percentage, flat)
  - `otp_purpose` (registration, login)
- Create all 17 tables per spec Section 3 with proper FK constraints
- Create indexes:
  - `courier_profiles` on `(current_location)` using GIST for PostGIS proximity
  - `orders` on `(status, tier, created_at)` for matching queries
  - `courier_locations` on `(courier_id, order_id, recorded_at)` for real-time queries
  - `otp_codes` on `(phone, expires_at)` for cleanup queries
- Create RLS policies (see spec Section 4):
  - Users: self SELECT/UPDATE only
  - Courier profiles: self SELECT + UPDATE (location/online), admin full access
  - Orders: customer self SELECT, courier assigned SELECT + status UPDATE, admin full
  - Pricing/commission: public SELECT (for quoting), admin INSERT/UPDATE
  - KYC: courier self INSERT, admin SELECT
  - Notifications: user self SELECT, admin INSERT
  - Support: user self SELECT/INSERT, admin full
  - Terms: public SELECT (published only), admin full
- Create seed data:
  - Default pricing rules (one per tier: four_wheel, two_wheel, on_foot)
  - Default commission rules (one per tier)
  - Initial admin user (phone + role=admin)
  - First terms_versions for customer and courier
- Create Supabase Storage buckets:
  - `kyc-documents` (private) — for ID photos, selfies, videos
  - `ticket-attachments` (private) — for support ticket files
  - `public-assets` (public) — for profile avatars, etc.
- **Verification**: `supabase db reset` runs all migrations; seed data present; RLS blocks unauthorized access (test with anon key)

### [ ] Step 4: Authentication System (OTP + Sessions)

Implement phone-based OTP authentication with Kavenegar SMS, session management, and role-based route guards.

- Create Kavenegar SMS service in `apps/web/src/lib/sms/kavenegar.ts`:
  - `sendOtp(phone, code)` — calls Kavenegar `verify/lookup.json` with pattern template
  - Error handling (rate limits, invalid phone, service down)
  - Persian SMS template registration note (pattern code required by Kavenegar)
- Create OTP service in `apps/web/src/lib/otp/`:
  - `generateOtp()` — secure 6-digit code
  - `storeOtp(phone, code, purpose)` — insert into `otp_codes` with 2-min expiry
  - `verifyOtp(phone, code, purpose)` — validate: not expired, not consumed, attempts < 5
  - Rate limiting: max 3 OTP requests per phone per hour
- Create API routes in `apps/api/`:
  - `POST /api/otp/request` — validate phone format, check user existence (login vs register), generate + send OTP
  - `POST /api/otp/verify` — verify code, create/update user, return session token
- Create session management:
  - Store session in Supabase Auth (create user with phone as identifier)
  - JWT token in httpOnly cookie
  - `getSession()` server-side helper, `useSession()` client hook
- Create auth context provider (`apps/web/src/lib/supabase/auth-provider.tsx`)
- Create auth pages:
  - `/login` — phone input → OTP input → redirect to role dashboard
  - `/register` — role selection (customer/courier) → phone input → OTP input → profile setup
- Create role-based route guards:
  - `withCustomerAuth()` — redirect to /login if not authenticated or not customer role
  - `withCourierAuth()` — redirect to /login if not authenticated or not courier role
  - `withAdminAuth()` — redirect to /login if not authenticated or not admin role
  - Middleware for server-side route protection
- Create terms acceptance component — shown on first login if latest terms not yet accepted
- **Verification**: can register as customer (phone → OTP → session); can register as courier (phone → OTP → KYC form); login flow works; route guards redirect correctly; OTP rate limiting works

### [ ] Step 5: Customer Registration & Dashboard

Build the customer-facing registration completion and dashboard shell.

- Customer registration completion form (after OTP verified):
  - Full name input
  - Terms acceptance (fetch latest `terms_versions` where role='customer' and is_published)
  - Store acceptance in `terms_acceptances`
- Customer dashboard layout (`/customer/dashboard`):
  - Header with logo, notification bell, profile menu
  - Quick action: "سفارش جدید" (new order) button
  - Active order card (if any) with live status
  - Recent orders list (last 5)
  - Wallet balance display
- Customer settings page (`/customer/settings`):
  - Edit full name
  - View phone number
  - Notification preferences
  - Logout
- Customer notification center (`/customer/notifications`):
  - List of `user_notifications` joined with `notifications`
  - Mark as read / mark all as read
  - Filter by category (operational / promotional)
- **Verification**: customer can complete registration; dashboard loads with empty states; settings page works; notifications page renders

### [ ] Step 6: Courier Registration & KYC

Build the courier registration flow with identity verification document uploads.

- Courier registration completion form (after OTP verified):
  - Full name input
  - National ID number (کد ملی) input with validation (10-digit Iranian format)
  - Foreign national code (کد اتباع) field — optional, shown if not Iranian national
  - Courier tier selection (چهارچرخ / دوچرخ / پیاده) with icons
  - National ID card photo upload (Supabase Storage `kyc-documents` bucket, signed URL)
  - Selfie/live photo upload
  - Optional short video upload (liveness)
  - Terms acceptance (fetch latest courier terms)
  - Submit → creates `courier_profiles` record with kyc_status='pending'
- File upload component:
  - Image picker (camera or gallery) with preview
  - Video recorder (optional, uses `getUserMedia`)
  - Upload to Supabase Storage with progress bar
  - Store signed URL in `courier_profiles`
- Courier dashboard layout (`/courier/dashboard`):
  - Availability toggle (online/offline) — updates `courier_profiles.is_online` + current location
  - Active order card (if assigned)
  - Available orders count (if courier-choice mode)
  - Earnings summary (today/week/month)
  - Rating display
  - Recent trips list
- Courier settings page (`/courier/settings`):
  - View/edit profile
  - View KYC status (pending / approved / rejected / needs_in_person_review)
  - Re-upload documents if rejected
  - View current terms
  - Logout
- **Verification**: courier can complete registration with document uploads; files stored in Supabase Storage; KYC status is 'pending'; dashboard shows correct status

### [ ] Step 7: Admin Courier Approval Queue

Build the admin interface for reviewing and approving courier KYC submissions.

- Admin layout sidebar navigation with sections: Dashboard, Couriers, Orders, Pricing, Payments, Notifications, Terms, Tickets, Analytics
- Courier approval queue page (`/admin/couriers`):
  - Table of couriers with kyc_status='pending' — name, phone, tier, submitted date
  - Filter by status (pending / approved / rejected / needs_in_person_review)
  - Search by name or phone
- Courier detail review modal/page:
  - View uploaded ID photo (image viewer with zoom)
  - View selfie/photo
  - View video (if uploaded)
  - View national ID number, foreign national code
  - Actions:
    - Approve (sets kyc_status='approved', approved_by, approved_at, courier can now accept orders)
    - Reject (sets kyc_status='rejected', requires rejection_reason text)
    - Flag for in-person review (sets kyc_status='needs_in_person_review')
    - Mark in-person verified (sets in_person_verified=true + approved)
  - Action confirmation dialogs with audit trail
- Courier list (all couriers, not just pending):
  - Full courier table with filters (status, tier, online/offline)
  - View courier profile, trip count, rating
  - Activate/deactivate courier (toggle `users.is_active`)
- **Verification**: admin can see pending couriers; can view KYC documents; approve/reject/flag actions work; approved courier shows in active list; rejected courier cannot log in to courier dashboard

### [ ] Step 8: Order Creation & Pricing Engine

Build the customer order creation flow with Neshan map integration and the pricing engine.

- Neshan map integration (`apps/web/src/lib/maps/neshan.ts`):
  - Initialize Leaflet map with Neshan tile layer
  - `searchAddress(query)` — call Neshan `/v2/search` for autocomplete
  - `getWalkingRoute(origin, destination)` — call Neshan `/v2/direction?type=foot` → extract distance in meters
  - `reverseGeocode(lat, lng)` — convert coordinates to address
  - Persian map labels, RTL controls
- Map components:
  - `AddressSearchInput` — autocomplete dropdown with Persian results
  - `LocationPickerMap` — click to set origin/destination, draggable markers
  - `RouteDisplayMap` — show walking route polyline between origin and destination
  - `LiveTrackingMap` — courier position marker (used in Step 11)
- Pricing engine (`apps/web/src/lib/pricing/engine.ts`):
  - `getActivePricingRule(tier)` — fetch latest active `pricing_rules` row for tier
  - `calculatePrice({ tier, distanceMeters, weightKg, pricingRule })` — compute base + distance + surcharge (see spec Section 5.2)
  - `getCommissionForOrder(order)` — fetch commission rule + compute commission amount
  - Unit tests for all pricing scenarios (Vitest)
- Order creation flow (`/customer/order/new`):
  - Step 1: Select courier tier (چهارچرخ / دوچرخ / پیاده) — cards with icons and descriptions
  - Step 2: Set pickup address (origin) — address search + map picker
  - Step 3: Set destination address — address search + map picker
  - Step 4: System calls Neshan walking route → calculates distance → runs pricing engine → shows price quote
  - Step 5: Enter parcel description + estimated weight (kg) → recalculate if weight affects surcharge
  - Step 6: Review summary (tier, origin, destination, distance, weight, price breakdown) → confirm
  - Step 7: Choose payment method (online / cash)
  - Create order record: generate order_number (PB-XXXXXX sequence), insert into `orders` with status='placed', snapshot pricing_rule_id
  - If online: redirect to ZarinPal (Step 9), if cash: order enters matching queue
- **Verification**: can select addresses via Neshan autocomplete; walking distance calculated correctly; price quote shows breakdown; order created in DB with correct status; pricing engine unit tests pass

### [ ] Step 9: Weight Dispute & Payment Integration

Build the weight discrepancy flow and ZarinPal online payment.

- Weight dispute flow:
  - Courier "flag weight discrepancy" UI button (active order detail page):
    - Input actual/flagged weight (kg)
    - System recalculates price with flagged weight + current pricing rule
    - Creates `weight_disputes` record (status: pending)
    - Updates order status to 'weight_dispute_pending'
    - Sends push notification + in-app notification to customer
  - Customer re-confirmation prompt (notification + dedicated page):
    - Shows original weight/price vs flagged weight/revised price
    - "تایید" (approve) → update order final_price, status back to 'in_transit', dispute resolved
    - "رد" (decline) → cancel order (status='cancelled', cancellation_reason='weight dispute declined')
    - Timeout handling: if no response within X minutes, admin gets notified
  - Admin dispute log view: all weight_disputes with customer decision, timestamp, for dispute resolution
- ZarinPal payment integration (`apps/web/src/lib/payment/zarinpal.ts`):
  - `createPayment(amount, orderId, description)` — call ZarinPal `PaymentRequest` → get authority + redirect URL
  - `verifyPayment(authority, amount)` — call ZarinPal `PaymentVerification` → confirm payment
  - Sandbox mode for testing
- Payment API routes:
  - `POST /api/payment/request` — create ZarinPal payment request, redirect to gateway
  - `POST /api/payment/verify` — ZarinPal callback handler, verify payment, update order.payment_status='paid', create wallet_transaction, redirect to order page
  - `GET /api/payment/status/[orderId]` — check payment status for polling
- Cash payment:
  - Simply set order.payment_method='cash', payment_status='pending' (until courier confirms delivery)
  - Courier marks delivery complete → if cash, admin sees it in reconciliation
- Order confirmation page (`/customer/order/[id]`):
  - Shows order details, status timeline, price
  - If online payment: payment status indicator
  - If cash: note that payment is due on delivery
- **Verification**: courier can flag weight dispute; customer gets notification and can approve/decline; price updates correctly; ZarinPal payment flow works (sandbox); cash payment option works; admin sees payment method for all orders

### [ ] Step 10: Matching System

Build the order-courier matching engine (both auto-assign and courier-choice modes).

- Matching configuration (admin-configurable, stored in a `settings` table or env):
  - `matching_mode`: 'auto_assign' | 'courier_choice'
  - `auto_assign_radius_m`: max walking distance for auto-assign (e.g., 2000m)
  - `courier_choice_radius_m`: max distance for showing orders to couriers
- Auto-assign mode:
  - When order is placed, query nearest available courier:
    ```sql
    SELECT cp.user_id, ST_Distance(cp.current_location, origin_point) as distance
    FROM courier_profiles cp
    WHERE cp.tier = $1
      AND cp.kyc_status = 'approved'
      AND cp.is_online = true
      AND cp.is_active = true
      AND NOT EXISTS (SELECT 1 FROM orders WHERE courier_id = cp.user_id AND status IN ('matched','picked_up','in_transit'))
    ORDER BY distance ASC
    LIMIT 1
    ```
  - Assign courier: update order.courier_id, status='matched', matched_at
  - Send notification to courier (push + in-app) with order details
  - Courier must accept within timeout (e.g., 60s) or order re-enters queue
- Courier-choice mode:
  - Available orders query: orders with status='placed', tier matches courier's tier, within radius
  - Show list of nearby orders to courier (sorted by distance)
  - Courier taps "accept" → atomic update (status='matched', courier_id) with conditional check
  - Handle race condition: if another courier accepted first, show "order no longer available"
- Courier order detail page (`/courier/orders/[id]`):
  - Order details: origin, destination, map, distance, weight, price, customer name + phone
  - Actions: "accept order" (choice mode), "navigate to pickup", "confirm pickup" (status→picked_up), "confirm delivery" (status→delivered), "flag weight discrepancy"
  - Customer contact: tap-to-call button
- Order status transition logic (server-side, atomic):
  - `placed → matched`: courier assigned
  - `matched → picked_up`: courier confirms pickup at origin
  - `picked_up → weight_dispute_pending`: courier flags discrepancy (optional)
  - `picked_up / weight_dispute_approved → in_transit`: courier en route to destination
  - `in_transit → delivered`: courier confirms delivery at destination
  - `delivered → paid/closed`: payment confirmed (auto for online, admin for cash)
  - Any state → cancelled: with reason logging
- **Verification**: auto-assign finds nearest courier of matching tier; courier-choice shows nearby orders; race conditions handled; order status transitions work; courier can accept/complete orders

### [ ] Step 11: Real-time Location Tracking

Build live GPS tracking for couriers, visible to customers and admins.

- Courier location sharing (`apps/web/src/hooks/useCourierLocation.ts`):
  - `navigator.geolocation.watchPosition()` with high accuracy option
  - Throttle updates to every 5–10 seconds (configurable)
  - POST location to `/api/courier/location` with: lat, lng, heading, speed, accuracy, battery_level
  - Server inserts into `courier_locations` table
  - Start tracking when order status = 'matched' through 'in_transit'
  - Stop tracking when order reaches terminal state
  - Handle permission denied / location unavailable errors
- Supabase Realtime subscription:
  - Customer subscribes to `courier_locations` channel filtered by `order_id`
  - Admin subscribes to all active courier locations
  - Auto-reconnect on connection loss
- Customer live tracking map (`/customer/order/[id]`):
  - Leaflet map with courier marker (updates in real-time)
  - Route polyline from origin to destination (from Neshan walking route)
  - Origin and destination markers
  - ETA estimate based on walking speed + remaining distance
  - Order status badge updates in real-time
- Admin live map (`/admin/orders` or dedicated `/admin/live-map`):
  - All active couriers on map with color-coded markers by status
  - Click courier → see order details, customer info
  - Filter by tier or status
  - Auto-refresh positions via Realtime
- Push notifications (web push):
  - Service worker registration for push
  - VAPID key pair generation
  - Subscribe customer to push on registration
  - Send push on: order matched, courier picked up, courier arrived, delivered, weight dispute
  - Fallback to in-app notification if push not supported
- **Verification**: courier location updates flow through Supabase Realtime; customer map shows live courier position; admin map shows all active couriers; push notifications delivered; tracking starts/stops with order lifecycle

### [ ] Step 12: Admin Pricing & Commission Management

Build the admin interface for managing pricing rules and commission settings.

- Pricing rules management page (`/admin/pricing`):
  - Current active rules table: tier, base_fee, per_km_rate, min_fee, weight surcharge settings, effective_date
  - "Edit rule" form per tier: base_fee, per_km_rate, min_fee, weight_surcharge_threshold, weight_surcharge_per_kg
  - On save: deactivate old rule (is_active=false), insert new rule with new effective_date (versioning)
  - Pricing history view: all past rules with dates, who set them, when deactivated
  - Changes do NOT affect existing orders (they reference their original pricing_rule_id)
  - Form validation: all values must be positive integers (Tomans)
- Commission rules management page (`/admin/commission` — or combined with pricing):
  - Current commission per tier: type (percentage/flat), value
  - Edit form: select type, enter value
  - Same versioning approach (new row, deactivate old)
  - Commission history view
- Admin dashboard overview (`/admin/dashboard`):
  - Key metrics cards: active orders, available couriers, today's revenue, pending KYC approvals
  - Quick links to all admin sections
  - Recent activity feed (new orders, courier approvals, disputes)
- **Verification**: admin can update pricing rules; old rules preserved; new orders use new pricing; existing orders keep old price; commission rules update correctly

### [ ] Step 13: Admin Order Monitoring & Analytics

Build the admin order monitoring dashboard and analytics.

- All orders page (`/admin/orders`):
  - Table: order_number, customer, courier, tier, status, price, payment_method, payment_status, created_at
  - Filters: status, tier, payment_method, date range
  - Search by order_number, customer phone, courier phone
  - Sortable columns
  - Pagination
  - Export to CSV (for reconciliation)
- Order detail view (`/admin/orders/[id]`):
  - Full order information
  - Map with origin, destination, route
  - Status timeline
  - Weight dispute details (if any)
  - Payment details (gateway ref, amount, status)
  - Customer and courier contact info
  - Commission breakdown (courier payout, platform commission)
- Live monitoring map (`/admin/live-map`):
  - All active couriers/orders on map
  - Real-time position updates
  - Status indicators
  - Click to view order details
- Weight dispute overview (`/admin/disputes` — or section of orders page):
  - All weight_disputes with customer decision, timestamps
  - Filter by decision (pending/approved/declined)
- Analytics page (`/admin/analytics`):
  - Revenue over time (daily/weekly/monthly chart)
  - Order count by tier (pie chart)
  - Courier trip counts leaderboard
  - Average order value
  - Active users (customers/couriers) over time
  - Cancellation rate
  - Weight dispute rate
  - Charts via Recharts or similar (RTL-compatible)
  - Date range selector
  - Export data
- **Verification**: admin can view all orders with filters; order detail shows complete info; live map shows active couriers; analytics charts render with correct data

### [ ] Step 14: Customer Dashboard & Wallet

Build the customer dashboard with payment history, wallet, and order management.

- Customer order history (`/customer/orders`):
  - List of all past and active orders
  - Status badges (active: highlighted, completed: muted, cancelled: red)
  - Filter by status, date range
  - Tap order → order detail page with full tracking
- Customer wallet (`/customer/wallet`):
  - Current balance display
  - Transaction history (credits, debits, order payments)
  - Top-up button → ZarinPal payment → add to wallet balance
  - Wallet can be used to pay for orders (deduct from balance)
- Customer payment history (`/customer/payments` — or part of wallet):
  - All payments (online + cash)
  - Payment status, gateway reference
  - Receipt download/view
- Active order tracking (`/customer/order/[id]` — enhanced from Step 11):
  - Live courier location on map
  - ETA display
  - Courier info (name, tier, rating)
  - Contact courier button (call)
  - Cancel order button (if status allows)
  - Status timeline (placed → matched → picked_up → in_transit → delivered)
- **Verification**: customer can see all orders; wallet shows balance and transactions; top-up works; active order tracking shows live courier; payment history is complete

### [ ] Step 15: Courier Dashboard & Earnings

Build the courier dashboard with earnings, trip history, and profile management.

- Courier earnings page (`/courier/earnings`):
  - Summary cards: today's earnings, this week, this month, total
  - Commission deducted breakdown
  - Net payout balance (pending payout)
  - Earnings chart over time
- Courier trip history (`/courier/trips`):
  - List of completed orders: date, origin→destination, distance, price, commission, net earnings, customer rating
  - Filter by date range
  - Detailed view per trip
- Courier active orders (`/courier/orders`):
  - Current active order (if any) with full details and actions
  - Available orders list (if courier-choice mode)
  - Recent completed orders
- Courier profile & KYC status (`/courier/profile`):
  - View/edit tier
  - KYC status display (with rejection reason if rejected)
  - Re-upload documents if needed
  - Total trips, average rating
  - Availability schedule (optional)
- Courier terms & conditions page:
  - View current terms
  - Re-accept if new version published
- **Verification**: courier sees correct earnings with commission deducted; trip history is complete; profile shows KYC status; can re-upload documents if rejected

### [ ] Step 16: Notifications, Support & Terms Management

Build the notification broadcast system, support ticketing, and terms management.

- Admin notification broadcast (`/admin/notifications`):
  - Compose notification form: title, message, category (operational/promotional), target_audience (customers/couriers/all)
  - Preview before send
  - Send → inserts into `notifications` table, creates `user_notifications` for all matching users
  - Notification history list with send date, category, audience, read count
- In-app notification center (shared component for customer + courier):
  - Bell icon in header with unread badge count
  - Dropdown or page with notification list
  - Mark as read, mark all as read
  - Filter by category
  - Push notification integration (web push API via service worker)
- Support ticket system:
  - Customer/courier create ticket (`/customer/support` or `/courier/support`):
    - Subject, initial message, optional attachment
    - Creates `support_tickets` + first `ticket_messages`
  - Ticket thread page:
    - Message list (user + admin messages, chronological)
    - Reply input with optional attachment
    - Status indicator (open/answered/closed)
  - Admin ticket management (`/admin/tickets`):
    - Ticket list with filters (status, priority, user role)
    - Respond to tickets (creates admin message, sets status='answered')
    - Close tickets
    - View all tickets across customers and couriers
  - Support phone number display (in-app banner or settings page) — from `NEXT_PUBLIC_SUPPORT_PHONE`
- Terms & conditions management (`/admin/terms`):
  - List of all terms_versions (customer and courier)
  - Create new version: role (customer/courier), version number, content (markdown editor)
  - Publish version (sets is_published=true, published_at)
  - Only one published version per role at a time (unpublish previous on publish)
  - View acceptance stats (how many users accepted each version)
- User terms acceptance flow:
  - On login, check if user has accepted latest published terms for their role
  - If not, show modal/page with terms content and accept button
  - Must accept to proceed to dashboard
- **Verification**: admin can broadcast notifications; users receive in-app + push notifications; support tickets work end-to-end; terms versioning works; users must accept new terms

### [ ] Step 17: Testing & Security Audit

Comprehensive testing and security review before launch.

- Unit tests (Vitest):
  - Pricing engine: all tiers, base fee, distance calculation, weight surcharge, min fee edge cases
  - OTP: generation, validation, expiry, rate limiting, attempt counting
  - Order state machine: all valid transitions, invalid transition rejection
  - Commission calculation: percentage and flat, per tier
  - Phone number validation (Iranian format)
  - Persian number conversion utility
  - Input validation schemas (Zod)
- Integration tests:
  - Supabase queries with RLS policies (test with anon key, user key, admin key)
  - Kavenegar SMS sending (mocked API)
  - ZarinPal payment request + verify (mocked gateway)
  - Neshan API calls (mocked responses)
  - File upload to Supabase Storage (mocked or local Supabase)
- E2E tests (Playwright):
  - Full customer journey: register → create order → track → receive delivery
  - Full courier journey: register → KYC → admin approval → accept order → complete delivery
  - Admin journey: approve courier → update pricing → monitor orders
  - Weight dispute flow: courier flags → customer approves/declines
  - Payment flow: online (sandbox) + cash
  - Support ticket: create → admin responds → close
- Security audit:
  - RLS policy verification (can user A access user B's data? → no)
  - OTP rate limiting (can attacker brute-force? → no, 5 attempts max)
  - Payment verification (can client fake payment? → no, server-side ZarinPal verify)
  - KYC document access (can non-admin view KYC docs? → no, private bucket + signed URLs)
  - XSS prevention (input sanitization, CSP headers)
  - CSRF protection (Next.js built-in)
  - SQL injection (all queries via Supabase client, parameterized)
  - Sensitive data exposure (no secrets in client bundle)
- Performance optimization:
  - Code splitting (lazy load admin, courier, customer route groups)
  - Image optimization (next/image for all static images)
  - Map lazy loading (load Leaflet only on map pages)
  - Bundle analysis (check for oversized chunks)
  - Supabase query optimization (proper indexes, select only needed columns)
- **Verification**: all unit tests pass; integration tests pass; E2E tests pass; security audit shows no critical issues; performance metrics acceptable

### [ ] Step 18: Final Polish & Deployment

UX polish, RTL audit, Persian text review, and production deployment setup.

- UX polish:
  - Loading states for all async operations (skeleton loaders, spinners)
  - Error states with Persian error messages and retry actions
  - Empty states with helpful illustrations and CTAs
  - Toast notifications for actions (order placed, payment success, etc.)
  - Form validation with inline Persian error messages
  - Optimistic UI updates where appropriate
  - Mobile responsiveness audit (all pages work on 360px–1920px)
  - Touch-friendly buttons (min 44px tap targets)
- RTL audit:
  - All pages render correctly RTL
  - Icons and directional elements flipped where needed
  - Maps controls positioned for RTL
  - No horizontal overflow on mobile
- Persian text review:
  - All UI labels in Persian (no English leaks)
  - Consistent terminology (سفارش, پیک, مشتری, مدیریت)
  - Error messages in Persian
  - Date/time formatting in Jalali (Persian calendar) — use `jalaali-js` or similar
  - Currency formatting (تومان suffix, Persian digits)
- PWA testing:
  - Installable on mobile Chrome/Safari
  - Splash screen with correct colors
  - Offline page (cached)
  - Background sync for order creation (if network drops)
- Deployment setup:
  - Vercel project configuration (build command, output dir, env vars)
  - Supabase production project setup (migrate schema, seed data, enable RLS)
  - Set all production environment variables
  - Custom domain configuration (if available)
  - SSL verification
  - Build verification: `pnpm build` succeeds with no errors
  - Deploy preview → smoke test all critical paths
  - Production deploy
- Final checklist:
  - [ ] Customer can register, create order, pay, track delivery
  - [ ] Courier can register, submit KYC, get approved, accept/complete orders
  - [ ] Admin can approve couriers, set pricing, monitor orders, send notifications
  - [ ] Weight dispute flow works end-to-end
  - [ ] Live tracking works in real-time
  - [ ] All Persian text is correct
  - [ ] RTL layout is correct everywhere
  - [ ] PWA is installable
  - [ ] No console errors
- **Verification**: production deployment is live; all critical user journeys work; no console errors; RTL correct; Persian text correct; PWA installable
