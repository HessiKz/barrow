# Project Specification: Pedestrian Courier Marketplace ("Piade Bar" — پیاده بار)

## 0. One-line summary
A two-sided, on-demand delivery marketplace app — functionally a lightweight clone of **Snapp Box (اسنپ باکس)** — but restricted to **non-motorized couriers only**: 4-wheel carts (چهارچرخ), 2-wheel carts (دوچرخ), and on-foot couriers with no equipment (پیاده). Built for the Iranian market, in Persian (RTL), targeting Iranian payment/SMS/map infrastructure.

Three user roles:
1. **Customer** (مشتری) — requests a delivery.
2. **Courier** (پیک) — fulfills deliveries, walking or pushing a cart.
3. **Admin** (مدیریت) — configures pricing, approves couriers, monitors everything.

---

## 1. Core business logic

### 1.1 Courier tiers & base pricing
Three courier categories, each with an admin-configurable base fee:
- **4-wheel cart (چهارچرخ)** — highest capacity, highest base fee.
- **2-wheel cart (دوچرخ)** — medium capacity, medium base fee.
- **On-foot / no equipment (پیاده)** — lowest capacity, lowest base fee.

Each tier's base fee and per-distance rate must be **independently configurable by admin** (not hardcoded), because rates will change over time and admin wants to tune them based on operational experience (number of completed trips, demand, etc.).

### 1.2 Pricing engine
- Final price = `base_fee[tier] + (distance × per_km_or_per_meter_rate[tier]) + any surcharges`.
- **Critical distinction**: distance must be calculated as **walking/pedestrian distance**, not driving distance. Do not use a standard driving-directions API distance matrix — must request walking-mode routing specifically.
- Price is shown to the customer **before** they confirm the order (quote-then-confirm flow), based on the rule currently set by admin.
- Admin can update pricing rules at any time; changes should NOT retroactively affect orders already quoted/placed.

### 1.3 Weight verification flow (no scale available)
Since couriers do not carry a scale/postal scale device:
1. Customer declares an estimated weight when creating the order.
2. If, once the courier physically picks up the parcel, the actual weight appears meaningfully different from what was declared (courier's judgment), the courier must be able to **flag a weight discrepancy** in-app.
3. This should trigger a **re-confirmation step with the customer** (in-app notification + call/telephone confirmation is acceptable as fallback) showing the revised price based on the corrected weight/tier.
4. Customer must **explicitly approve** the new price for the order to continue. If they decline, the order is **cancelled** (باربری انجام نشه) — courier does not proceed with delivery.
5. This confirmation event and outcome (approved/cancelled) must be logged for admin visibility/dispute resolution.

### 1.4 Commission
- Admin sets commission % (or flat fee) per completed order, deducted from courier payout. Must be configurable per tier if needed.

---

## 2. User flows

### 2.1 Customer flow
1. **Registration**: phone number entry → OTP SMS verification → account created.
2. **Create order**: select courier tier (4-wheel / 2-wheel / on-foot) → enter pickup address (origin) and destination address → enter parcel description + estimated weight → system computes price using current pricing rules → customer reviews and **confirms** price → order is placed and enters matching queue.
3. **Live tracking**: once a courier is assigned, customer sees courier's live location on a map, from pickup through delivery.
4. **Weight discrepancy handling**: if courier flags a weight mismatch mid-delivery, customer receives a prompt with updated price and must approve or reject (see 1.3).
5. **Payment**: choose online payment (gateway) or offline/cash-on-delivery. If cash, admin dashboard must still be able to see and reconcile that the order was paid this way (see 4.3).
6. **Notifications**: customer can receive admin broadcast notifications (promotional and non-promotional/operational), plus order-status notifications.
7. **Support**: access to support ticketing / hotline number from within the app.
8. **Customer dashboard** (later phase): view payment history, wallet balance, past/active parcels.

### 2.2 Courier flow
1. **Registration**: phone number + OTP, then **KYC / identity verification**:
   - Upload photo of national ID card (کارت ملی), or residency/foreign national ID code (کد اتباع) for non-citizen couriers.
   - Submit a live photo and/or short video of themselves for identity confirmation (liveness-style check) — matched against the ID document.
   - If a courier cannot complete verification digitally, provide a fallback path: **in-person verification** at an office (i.e., an admin-side manual approval flow with an "in-person verified" flag, no code needed for the physical part, but admin panel needs a way to mark this).
   - Admin must **approve/reject** each courier registration before the courier can accept orders — do not auto-activate couriers.
2. **Profile**: courier selects/declares their tier (4-wheel cart / 2-wheel cart / on-foot) — this could also be inferred from the type of order they accept, but the profile should record their default equipment.
3. **Receiving orders**: once matched (see Section 3), courier sees order details — origin, destination, declared parcel weight, price, customer contact.
4. **Weight discrepancy flagging**: ability to flag "actual weight differs from declared" mid-order, which triggers the re-confirmation flow (1.3).
5. **Live location sharing**: courier's app shares live GPS location continuously while an order is active, for both customer and admin tracking.
6. **Earnings**: courier dashboard shows completed trips, tier-based base pay, commission deducted, and running payout balance.
7. **Rules & terms**: courier must accept terms & conditions at registration; these are **editable by admin** at any time (versioned agreement, courier may need to re-accept on major changes).

### 2.3 Admin flow
1. **Pricing rule management**: set/update base fee and per-distance rate per courier tier, at any time.
2. **Commission management**: set commission % or flat fee per order/tier.
3. **Courier approval queue**: review submitted KYC documents (ID photo, video/photo liveness) and approve/reject/flag-for-in-person-review.
4. **Order monitoring**: see all orders (active, completed, cancelled), live map of active couriers/orders, weight-discrepancy disputes.
5. **Payment reconciliation**: for every order, see whether payment was online (gateway-confirmed) or cash/offline, and reconcile totals — admin needs full financial visibility regardless of payment method chosen by the customer.
6. **Notifications/broadcast**: send announcements to customers and/or couriers — must support both **promotional** and **non-promotional/operational** categories, and target either audience (or both).
7. **Terms & conditions management**: edit and publish the rules that customers and couriers must accept, with version history.
8. **Analytics**: view courier trip counts, revenue, active users, etc. — feeds into admin's ability to adjust pricing based on real operational data.
9. **Support/ticketing oversight**: view and respond to support tickets raised by either customers or couriers.

---

## 3. Matching system (customer ↔ courier)
- Purpose: connect a placed order to the right available courier.
- Two acceptable models (pick one for MVP, can support both later):
  - **(a) Auto-assign**: system automatically assigns the *nearest available courier* of the requested tier.
  - **(b) Courier-choice**: system shows *nearest pending orders* to available couriers of matching tier, and the courier selects which to accept.
- Requires both customer and courier profiles/live locations to exist before this system can function — **this depends on Sections 2.1 and 2.2 being complete first.**
- Matching should only offer orders to couriers whose approved tier matches the order's requested tier.
- Distance for "nearest courier" matching should also be walking-distance-aware where possible (or at minimum, straight-line/haversine distance as an MVP approximation, upgradeable later).

---

## 4. Platform / infrastructure requirements

### 4.1 Maps & routing
- Maps come from **OpenStreetMap** (tiles, search and routing), served through our own API so phones need no foreign host:
  - Address input/autocomplete.
  - Walking-mode distance/route calculation (see 1.2).
  - Live location rendering on map for tracking (2.1.3, 2.2.5).
- Every map shows the «© OpenStreetMap» attribution.
- Do not use Google Maps as the primary provider (access/reliability issues in Iran).

### 4.2 SMS OTP (authentication)
- Integrate an Iranian SMS gateway (e.g., Kavenegar, Farapayamak, or similar "sadeghane" pattern-message provider) for:
  - **Level-1 OTP verification** for customer registration/login.
  - Courier registration/login OTP as well.
- Must support Persian pattern-based SMS templates (required by Iranian SMS providers' compliance rules).

### 4.3 Payment
- **Online payment**: integrate an Iranian payment gateway — ZarinPal or IDPay are the standard choices — for in-app card payment.
- **Offline/cash payment**: must still be a selectable option at checkout; the order record must store which payment method was used so admin can reconcile (see 3.5 in admin flow).

### 4.4 KYC / identity verification
- No automated third-party ID-verification API is assumed by default (this is expensive/complex) — **MVP approach**: courier uploads ID photo + selfie/video, admin manually reviews and approves in the admin panel. Leave the door open to plug in an automated verification service later without redesigning the schema (i.e., store documents + a status enum: `pending / approved / rejected / needs_in_person_review`).

### 4.5 Notifications
- Push notifications (web push for PWA, or native push if a native app is built later) for order status updates, price re-confirmation prompts, and admin broadcasts.
- Notification records should carry a `category` field: `operational` vs `promotional`, and a `target_audience` field: `customers` / `couriers` / `all`.

### 4.6 Support / ticketing
- In-app support ticket system (create ticket, admin responds, ticket thread, status: open/answered/closed).
- Also display a support phone number in-app as a fallback channel.

### 4.7 Chatbot (optional, later phase)
- An optional chatbot integration can be added later for basic support/FAQ handling — not required for MVP.

---

## 5. Branding / design constraints
- **Color palette**: light cream / warm off-white (کرم روشن) as the primary brand color — explicitly **not** Snapp's green and **not** Tapsi's orange/red, to be visually distinct from those competitors.
- Logo and full visual identity (palette + theme) should be finalized and locked in during Phase 1, before feature development begins.
- UI language: Persian, right-to-left (RTL) layout throughout.

---

## 6. Recommended technical approach (for the build agent)

- **Platform**: Build as a responsive **web app (PWA)** first — one app for customers, one for couriers (can be the same codebase with role-based views/routes), plus a separate **admin web dashboard**. Do not build native iOS/Android apps in the MVP phase; that is an explicit later phase if the client wants it.
- **Backend/infra**: Use a backend-as-a-service (e.g., Supabase or Firebase) for auth, real-time database (for live location updates and order status), and file storage (KYC document uploads) — this avoids building real-time infrastructure and file handling from scratch.
- **Real-time location tracking**: courier app pushes location updates on an interval (e.g., every 5–10 seconds while an order is active) to the real-time DB; customer/admin map subscribes to those updates.
- **Data model should include at minimum**:
  - `users` (role: customer/courier/admin, phone, auth status)
  - `courier_profiles` (tier, KYC documents, KYC status, approval status, in_person_verified flag)
  - `pricing_rules` (tier, base_fee, per_distance_rate, effective_date, set_by_admin)
  - `orders` (customer_id, courier_id nullable, tier, origin, destination, declared_weight, quoted_price, status, payment_method, payment_status, created_at)
  - `weight_disputes` (order_id, flagged_weight, original_weight, revised_price, customer_decision, timestamp)
  - `notifications` (category, target_audience, message, sent_at)
  - `support_tickets` (user_id, subject, thread, status)
  - `terms_versions` (role: customer/courier, version, content, published_at)
- **Order status state machine** (suggested): `placed → matched → picked_up → (optional: weight_dispute_pending) → in_transit → delivered → paid/closed`, plus `cancelled` as a terminal state reachable from several points.

---

## 7. Phased delivery plan (agreed with client)

| Phase | Deliverable |
|---|---|
| **1** | Brand identity (logo, color palette, theme) + foundational web app skeleton/MVP scaffold. |
| **2** | Core features: courier profile/registration panel; customer panel for placing an order (origin, destination, tier, price quote, confirmation) — the "trip booking" core. |
| **3** | Matching system: connect customer orders to couriers (auto-assign nearest, or courier-choice of nearest orders). Depends on Phase 2 profiles existing. |
| **4** | Dashboards: admin dashboard (pricing, commission, analytics, user management) and customer dashboard (payments, wallet, order history); courier dashboard refined further if needed. |
| **5** | QA/testing: bug fixes, security review, UX polish before launch. |

Native Android/iOS apps, automated KYC verification, and chatbot integration are explicitly **out of scope for the MVP** and should be scoped as separate follow-on phases if the client wants them.

---

## 8. Explicit non-goals for MVP
- No motorized couriers/vehicles (this product is intentionally pedestrian/cart-only — do not build motorcycle/car logistics features).
- No automated document-verification API integration (manual admin review is sufficient for v1).
- No native mobile apps (web/PWA only) unless explicitly requested as a follow-on phase.
- No advanced route-optimization/dispatch AI beyond "nearest available courier" — treat as a later enhancement, not MVP.
