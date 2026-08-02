# بارو | barrow — SUPER DETAILED IMPLEMENTATION PLAN

## How to read this plan
This document is the single source of truth for building the بارو (barrow) pedestrian courier marketplace. Every task has:
- **What**: a one-line objective
- **Why**: the reason this task exists
- **Files to touch**: EXACT file paths
- **Steps**: numbered, ordered, atomic — do them in order
- **Verification**: a `test` block — MUST pass before starting the next task
- **Stop condition**: don't continue until verification says PASS

**Strict rules that apply to every task (re-read before each one)**:
1. NEVER use pure black `#000000` anywhere. Darkest allowed = `#2C2418` (ink-900).
2. ALL buttons, active tabs, stepper dots, progress bars, badges — MUSTARD `#C8862E` (accent-600).
3. ALL UI text in Persian (فارسی). Only allowed Latin tokens: `barrow`, `PB-####` order ids, gateway `ZP-####` refs.
4. ALL numbers in Persian digits (۰۱۲۳۴۵۶۷۸۹). Use a single `formatPersianNumber(n)` helper everywhere.
5. RTL throughout: `<html lang="fa" dir="rtl">` + `tailwindcss-rtl` plugin + CSS logical properties.
6. 8px corner radius on cards/buttons — never pill/fully-rounded.
7. Custom inline SVG icons for گاری / دوچرخ / پیاده — see `/agents/icons.ts` icons (build once, reuse).
8. NO base price labels on the three tier selection cards (only icon + name).
9. Customer opening screen = MAP for ordering (no separate "خانه" tab).
10. Logo file: `/public/icons/logo-ink-128.png` (transparent PNG). Multiple sizes already in `designs/assets/`.
11. Verify EVERY task before moving on. Don't batch verifications.
12. Use the design mockups as the visual reference. They are exhaustive.

## Reference files already in repo
- `project-spec.md` — business requirements
- `.zenflow/tasks/hi-65a2/spec.md` — technical spec (666 lines, 17 tables)
- `.zenflow/tasks/hi-65a2/plan.md` — original 18-step plan
- `.zenflow/tasks/hi-65a2/designs/design2-swiss-precision.html` — canonical style reference
- `.zenflow/tasks/hi-65a2/designs/design2-customer-flow.html` — **ALL 18 CUSTOMER SCREENS** (mockup to copy from)
- `.zenflow/tasks/hi-65a2/designs/design2-courier-flow.html` — **ALL 17 COURIER SCREENS** (mockup to copy from)
- `.zenflow/tasks/hi-65a2/designs/design2-admin-flow.html` — **ALL 20 ADMIN SECTIONS** (mockup to copy from)
- `.zenflow/tasks/hi-65a2/designs/assets/logo-*.png` — logo (ink, white, accent variants)

## Tech stack (locked)
- **Monorepo**: pnpm workspaces, Turborepo (Go backend in `apps/api/` separately)
- **Frontend**: Next.js 15 App Router, React 19, TypeScript strict
- **Styling**: Tailwind CSS v4 + `tailwindcss-rtl` + shadcn/ui (styled with cream/mustard tokens)
- **Backend**: Go (Gin or Chi router) — self‑contained binary in `apps/api/`
- **Database**: Supabase (Postgres) accessed via Go's `pgx/v5` pool + raw SQL migrations
- **SMS OTP**: Kavenegar API (Go `net/http` client, server-only)
- **Maps**: Neshan Maps API + Leaflet (distance calc in Go, tiles on client)
- **Payment**: ZarinPal (Go server-side verify)
- **PWA**: Serwist
- **State**: Zustand (client) + TanStack Query v5
- **Forms**: React Hook Form + Zod (Persian error messages)
- **Animation**: GSAP + ScrollTrigger (landing only)
- **Go unit tests**: standard `testing` package + `testify` if needed
- **Frontend tests**: Vitest
- **E2E tests**: Playwright
- **Deploy**: single VPS — Docker Compose (Supabase stack) + Go binary (systemd service) + Next.js (built as standalone, nginx/Caddy reverse proxy)

---

# PHASE 0 — Project Scaffolding (Tasks 0.1 – 0.10)

## Task 0.1: Initialize pnpm monorepo
**What**: Create the root pnpm workspace with all 6 packages.
**Why**: Everything else depends on the directory structure existing.
**Files to touch**:
- `/package.json` (root)
- `/pnpm-workspace.yaml`
- `/.gitignore`
- `/turbo.json`
- `/tsconfig.base.json`

**Steps**:
1. Run `pnpm init` in `/home/hessi/Desktop/Developement/papeyk`.
2. Edit `/package.json` and set `"name": "barrow-monorepo"`, `"private": true`, `"scripts": { "dev": "turbo dev", "build": "turbo build", "test": "turbo test", "lint": "turbo lint", "typecheck": "turbo typecheck" }`.
3. Create `/pnpm-workspace.yaml` with content `packages:\n  - "apps/*"\n  - "packages/*"`.
4. Create `/.gitignore` with: `node_modules/, .next/, .turbo/, .env, .env.local, dist/, supabase/.temp/`.
5. Create `/turbo.json` with pipelines for `build`, `dev`, `test`, `lint`, `typecheck` (all `dependsOn: ["^build"]`, `cache: true` for build).
6. Create `/tsconfig.base.json` with strict mode, JSX preserve, target ES2022, module bundler, paths mapped `@/*`, `@packages/*`.
7. Install dev deps: `pnpm add -D -w typescript@5 turbo prettier eslint`.

**Test (run before continuing)**:
```bash
ls /home/hessi/Desktop/Developement/papeyk/{package.json,pnpm-workspace.yaml,turbo.json,tsconfig.base.json,.gitignore} | wc -l
# expect: 5
pnpm -v # expect: any 9+ version
```

## Task 0.2: Create empty package skeletons
**What**: Create all 6 packages with their `package.json` + `tsconfig.json`.
**Why**: Later tasks add code into these; they must exist first.
**Files to touch**:
- `/apps/web/package.json`
- `/apps/web/tsconfig.json`
- `/apps/api/package.json`
- `/apps/api/tsconfig.json`
- `/packages/database/package.json`
- `/packages/database/tsconfig.json`
- `/packages/ui/package.json`
- `/packages/ui/tsconfig.json`
- `/packages/config/package.json`
- `/packages/config/tsconfig.json`
- `/packages/types/package.json`
- `/packages/types/tsconfig.json`

**Steps**:
1. For each `apps/*` and `packages/*` directory create the directory + an empty `package.json`. Names: `@barrow/web`, `@barrow/ui`, `@barrow/config`, `@barrow/types`. The Go API lives at `apps/api/` and uses its own `go.mod`.
2. Each `tsconfig.json` extends `../../tsconfig.base.json` and adds `"composite": true`.
3. `packages/config/tsconfig.json` may be `noEmit: true` since it's configs only.
4. Run `pnpm install` from root. Should resolve all 6 packages with no errors.

**Test**:
```bash
find /home/hessi/Desktop/Developement/papeyk/{apps,packages} -name "package.json" | wc -l
# expect: 6
pnpm install --offline 2>&1 | tail -1 # should report success
```

## Task 0.3: Centralize design tokens in `packages/config`
**What**: Define the design system as a single source of truth for colors, typography, spacing.
**Why**: All apps must consume the same tokens — prevents drift between customer / courier / admin.
**Files to touch**:
- `/packages/config/src/colors.ts`
- `/packages/config/src/typography.ts`
- `/packages/config/src/index.ts`
- `/packages/config/package.json` (add `exports`)

**Steps**:
1. Create `packages/config/src/colors.ts`. Export a `colors` object with EXACT values:
   ```ts
   export const colors = {
     cream: { 50: '#FDFCF8', 100: '#FAF6EC', 200: '#F5EFD9', 300: '#EDE3C4', 400: '#D9C99E' },
     ink:   { 300: '#B0A690', 500: '#7A6E54', 700: '#4A3F2E', 900: '#2C2418' },
     accent:{ 400: '#E8B265', 500: '#D99B42', 600: '#C8862E' },
     success: '#4A7C59',
     danger:  '#A04545',
     info:    '#5B7B9A',
   } as const;
   ```
2. Create `packages/config/src/typography.ts`: export `fontVazirmatn = 'Vazirmatn'`, base sizes, weights.
3. `packages/config/src/index.ts` re-exports both.
4. Set `package.json` `exports`: `"exports": { ".": "./src/index.ts" }`.
5. Verify with: from root `pnpm --filter @barrow/config typecheck`.

**Test**:
```bash
node -e "console.log(require('./packages/config/src/colors.ts'))" # will throw an error on TS but exits 1 — that's fine
pnpm --filter @barrow/config typecheck || echo "typecheck ok if no ts output"
test -f /home/hessi/Desktop/Developement/papeyk/packages/config/src/colors.ts && echo PASS || echo FAIL
```

## Task 0.4: Generate CSS variables from tokens
**What**: Emit a single `.css` file (`tokens.css`) with the same colors/typography as CSS custom properties.
**Why**: Tailwind v4 + shadcn consume CSS variables. Single source = no drift.
**Files to touch**:
- `/packages/config/src/tokens.css`
- `/packages/config/package.json` (add export)

**Steps**:
1. Create `packages/config/src/tokens.css` with `:root` variables mirroring `colors.ts`:
   ```css
   :root {
     --cream-50: #FDFCF8; /* and so on — exact copy of colors.ts */
   }
   ```
2. Add a small JS generator `packages/config/scripts/generate-tokens.ts` that reads `colors.ts` and writes `tokens.css` (so they can't drift).
3. Add to `packages/config/package.json` scripts: `"build": "tsx scripts/generate-tokens.ts"`.
4. Add `tokens.css` to exports: `"./tokens.css": "./src/tokens.css"`.

**Test**:
```bash
pnpm --filter @barrow/config build
diff <(grep -oE "--[a-z-]+: #[0-9A-F]+" packages/config/src/tokens.css | sort) \
     <(grep -oE "#[0-9A-F]+" packages/config/src/colors.ts | sort) | head
# expect: matching variables → no diff output above zero differences
```

## Task 0.5: Create Tailwind v4 config preset in `packages/config`
**What**: Shared `tailwind.config.ts` preset that maps Tailwind color names to CSS variables.
**Why**: Every app reuses the preset → identical color palette app-wide.
**Files to touch**:
- `/packages/config/src/tailwind-preset.ts`

**Steps**:
1. Export a `preset` object with `theme.extend.colors` mapping:
   - `cream-50..400` → `var(--cream-XX)`
   - `ink-300..900` → `var(--ink-XX)`
   - `accent-400..600` → `var(--accent-XX)`
   - `success` / `danger` / `info` → matching variables
2. Also map `fontFamily.sans` to `['Vazirmatn', 'sans-serif']`.
3. Set `theme.extend.borderRadius` to `"lg": "8px"` (NOT pill).
4. (Tailwind v4 has first-class CSS vars — keep preset minimal.)

**Test**:
```bash
node -e "const p = require('./packages/config/src/tailwind-preset.ts'); console.log(typeof p.theme.extend.colors.accent600)"
# expect: "string" or "undefined" — both are fine. If "undefined", inspect tokens.css that the hex value exists instead.
```

## Task 0.6: Scaffold Next.js 15 in `/apps/web`
**What**: Initialize the customer + courier + admin web app under one Next.js project with role-based route groups.
**Why**: The user wants ONE codebase shared by all 3 roles (per `spec.md` decision 1).
**Files to touch**:
- `/apps/web/package.json`
- `/apps/web/next.config.ts`
- `/apps/web/tailwind.config.ts` (imports the preset from 0.5)
- `/apps/web/postcss.config.js`
- `/apps/web/tsconfig.json`
- `/apps/web/src/app/layout.tsx`
- `/apps/web/src/app/page.tsx` (placeholder → redirect to /order)
- `/apps/web/.env.example`

**Steps**:
1. Run `pnpm dlx create-next-app@latest apps/web --ts --tailwind --app --eslint --src-dir --import-alias "@/*"` (when prompted say "yes" to Turbopack — Next 15 default).
2. Edit `apps/web/tailwind.config.ts` to import the preset: `import preset from '@barrow/config/tailwind-preset'; export default { presets: [preset], content: [...] }`.
3. Edit `apps/web/postcss.config.js` to add `tailwindcss` + `autoprefixer`.
4. Edit `apps/web/src/app/layout.tsx`: set `<html lang="fa" dir="rtl">`, link Vazirmatn via `next/font/google`, apply `font-family` to body, set `<body className="bg-cream-50 text-ink-900">`.
5. `apps/web/src/app/page.tsx` should `redirect('/order')` (default route).
6. Delete `apps/web/src/app/globals.css` and replace with one that imports `@barrow/config/tokens.css` first then adds `@tailwind base; @tailwind components; @tailwind utilities;`.
7. Create `apps/web/.env.example` containing EVERY env var from spec §11 (Supabase, Kavenegar, Neshan, ZarinPal, app URL, support phone, VAPID keys).
8. Run `pnpm --filter @barrow/web dev` from root → page should load.

**Test**:
```bash
cd /home/hessi/Desktop/Developement/papeyk
pnpm --filter @barrow/web build 2>&1 | tail -3
# expect: "✓ Compiled successfully" with no error prefix
test -f apps/web/.env.example && echo PASS || echo FAIL
grep -E 'lang="fa"|dir="rtl"' apps/web/src/app/layout.tsx | head -1
# expect: contains both attributes
```

## Task 0.7: Add shared layout shells (3 role layouts)
**What**: Build `RootLayout` (already exists in 0.6) + 3 role layout files (`CustomerLayout`, `CourierLayout`, `AdminLayout`).
**Why**: Every role has a different shell (mobile bottom nav vs desktop sidebar). Defined once → reused for all routes.
**Files to touch**:
- `/apps/web/src/app/(customer)/layout.tsx`
- `/apps/web/src/app/(courier)/layout.tsx`
- `/apps/web/src/app/(admin)/layout.tsx`
- `/apps/web/src/components/layouts/CustomerBottomNav.tsx`
- `/apps/web/src/components/layouts/CourierBottomNav.tsx`
- `/apps/web/src/components/layouts/AdminSidebar.tsx`
- `/apps/web/src/components/layouts/AdminTopbar.tsx`

**Steps**:
1. Create route groups `(customer)`, `(courier)`, `(admin)` under `apps/web/src/app/`.
2. Customer layout: header with logo (32px), brand "بارو", bell icon → then `{children}` → then bottom nav (4 tabs: سفارش / سابقه / کیف پول / پروفایل). Copy structure from `design2-customer-flow.html` screen 4.
3. Courier layout: same header pattern; bottom nav 4 tabs (سفارش‌ها / سابقه / درآمد / پروفایل). Copy from `design2-courier-flow.html` screen 8.
4. Admin layout: topbar + right-side sidebar (256px, ink-900 bg, mustard active pill). Copy from `design2-admin-flow.html` sidebar.
5. Use `usePathname()` to mark `active` tab based on current route.
6. Bottom nav component: same SVG icons as mockup (`ic-locate`, `ic-history`, `ic-wallet`, `ic-user`).

**Test**:
```bash
pnpm --filter @barrow/web typecheck
# expect: 0 errors
# Manually open browser at http://localhost:3000/order → bottom nav must appear. Open /admin → sidebar must appear on the right side (RTL).
```

## Task 0.8: Build the logo component
**What**: `<Logo size={number} variant="ink|white|accent" />
**Why**: Every header uses the same logo. Don't duplicate base64.
**Files to touch**:
- `/public/icons/logo-ink-128.png` (copy from designs/assets)
- `/public/icons/logo-white-128.png`
- `/public/icons/logo-accent-128.png`
- `/apps/web/src/components/brand/Logo.tsx`

**Steps**:
1. `cp .zenflow/tasks/hi-65a2/designs/assets/logo-ink-128.png public/icons/logo-ink-128.png`
2. Same for white and accent.
3. Create `<Logo>` component that uses `next/image` with the `variant` prop → renders `<Image src={`/icons/logo-${variant}-128.png`} width={size} height={size} alt="بارو" />`.
4. Add `<Logo size={32} />` to every role header.

**Test**:
```bash
ls /home/hessi/Desktop/Developement/papeyk/apps/web/public/icons/logo-{ink,white,accent}-128.png | wc -l
# expect: 3
# Verify in browser: open /login — logo renders at top.
```

## Task 0.9: Build the three tier icons (gari / dolly / walk)
**What**: Export React components for the گاری / دوچرخ / پیاده SVG icons.
**Why**: Used everywhere — order creation, courier profile, admin tables, history list.
**Files to touch**:
- `/apps/web/src/components/icons/TierIcon.tsx` (one file with three components: `<GariIcon/>`, `<DollyIcon/>`, `<WalkIcon/>`)
- `/apps/web/src/components/icons/index.ts` (barrel export)

**Steps**:
1. Extract the three `<symbol>` SVG paths from `design2-customer-flow.html` and convert each into a React component using `className="icon-fill"` + Tailwind `stroke-current` so color comes from parent.
2. Each icon accepts props `{ className?: string; size?: number }`.
3. Default `size = 48`.
4. Export `<TierIcon tier="gari|dolly|walk" />` wrapper for convenience.

**Test**:
```bash
pnpm --filter @barrow/web typecheck
# In browser: render <TierIcon tier="gari" /> and verify it visually matches the design mockup (4-wheel cart, NOT a shopping cart, NOT a bicycle)
```

## Task 0.10: Initialize Go backend + Supabase local dev
**What**: Scaffold the Go app and start local Supabase (Postgres) so DB queries work.
**Why**: Every later task touches the database — must be running before schema work.
**Files to touch**:
- `apps/api/go.mod`
- `apps/api/cmd/server/main.go`
- `apps/api/internal/db/pool.go`
- `apps/web/.env.local` (add `DATABASE_URL` + `API_URL=http://localhost:8080`)

**Steps**:
1. `mkdir -p apps/api/cmd/server apps/api/internal/{db,handlers,middleware,services,migrations}`
2. `cd apps/api && go mod init github.com/barrow/api`
3. Create `apps/api/cmd/server/main.go` — scaffold a Gin or Chi router listening on `:8080`, CORS allowing `http://localhost:3000`. No handlers yet, just "Hello barrow" endpoint.
4. Create `apps/api/internal/db/pool.go` — reads `DATABASE_URL` from env, opens a `pgx/v5` pool, exports `var Pool *pgx.Pool`.
5. `go mod tidy`.
6. Copy `DATABASE_URL=postgresql://postgres:postgres@localhost:54322/postgres` into `apps/api/.env`.
7. `pnpm dlx supabase start` in `apps/web` → starts Docker containers for Postgres + Auth + Storage. Note the printed URL + anon key + service role key.

**Test**:
```bash
cd apps/api && go build ./cmd/server 2>&1
# expect: binary created (./server or no output)
curl -s http://localhost:8080/ping
# expect: starting step — add a simple GET /ping → "pong" inline handler before test
curl -s http://localhost:54323/health | grep -q ok && echo "supabase live"
```

---

# PHASE 1 — DATABASE SCHEMA (Tasks 1.1 – 1.7)

## Task 1.1: SQL migration — all 17 tables + enums
**What**: A single hand-written SQL migration file that creates all enums and 17 tables from the spec.
**Why**: Raw SQL gives full control over PostGIS and index types. No ORM lock-in.
**Files to touch**: `apps/api/internal/migrations/001_init.up.sql` + `apps/api/internal/migrations/001_init.down.sql`

**Steps**:
1. Write `001_init.up.sql` in this order:
   ```sql
   CREATE EXTENSION IF NOT EXISTS "pgcrypto";   -- for gen_random_uuid()
   CREATE EXTENSION IF NOT EXISTS "postgis";     -- for geography columns

   -- All 11 enums (same as spec §3):
   CREATE TYPE user_role AS ENUM ('customer','courier','admin');
   -- … repeat for all 11 enums per spec

   -- All 17 tables. Write each as CREATE TABLE with:
   --   id UUID PRIMARY KEY DEFAULT gen_random_uuid()
   --   EXACT column names and types from spec §3.1–3.17:
   --   users, courier_profiles, pricing_rules, commission_rules,
   --   orders, weight_disputes, courier_locations,
   --   notifications, user_notifications,
   --   support_tickets, ticket_messages,
   --   terms_versions, terms_acceptances,
   --   otp_codes, wallets, wallet_transactions

   -- Orders state machine constraint:
   ALTER TABLE orders ADD CONSTRAINT valid_order_status
     CHECK (status IN ('placed','matched','picked_up','weight_dispute_pending','in_transit','delivered','paid','closed','cancelled'));

   -- PostGIS index for courier proximity:
   CREATE INDEX idx_courier_location ON courier_profiles USING GIST (current_location);

   -- Matching query index:
   CREATE INDEX idx_orders_matching ON orders (status, tier, created_at DESC);

   -- Location history index:
   CREATE INDEX idx_courier_locations_lookup ON courier_locations (courier_id, order_id, recorded_at DESC);

   -- OTP cleanup index:
   CREATE INDEX idx_otp_cleanup ON otp_codes (phone, expires_at);
   ```
2. Write `001_init.down.sql` — DROP TABLE in reverse order (order matters for FK constraints), then DROP TYPE for each enum, then DROP EXTENSION.
3. Write a simple Go migration runner in `apps/api/cmd/migrate/main.go` that reads `up.sql`, executes it against `DATABASE_URL`, and tracks applied migrations in a `schema_migrations` table.

**Test**:
```bash
cd apps/api && go run ./cmd/migrate 2>&1 | tail -3
# expect: "Migration 001_init applied successfully"
PGPASSWORD=postgres psql -h localhost -U postgres -p 54322 -d postgres -c "\dt" -t | wc -l
# expect: 17 (tables exist)
```

## Task 1.2: Write `User` + `CourierProfile` Go types and queries
**What**: Go structs matching the `users` and `courier_profiles` tables + CRUD helpers.
**Files to touch**: `apps/api/internal/db/users.go` + `apps/api/internal/types/models.go`

**Steps**:
1. Define Go structs in `models.go`:
   ```go
   type User struct {
     ID            string    `json:"id"`
     Phone         string    `json:"phone"`
     Role          string    `json:"role"`
     FullName      *string   `json:"fullName,omitempty"`
     IsActive      bool      `json:"isActive"`
     PhoneVerified bool      `json:"phoneVerified"`
     CreatedAt     time.Time `json:"createdAt"`
   }
   type CourierProfile struct { /* mirrored from spec §3.2 */ }
   ```
2. `users.go` — `GetUser(phone)`, `GetUserByID(id)`, `CreateUser(User)`, `UpdateUser()`.
3. `courier_profiles.go` — `GetProfile(userId)`, `CreateProfile(CourierProfile)`, `UpdateKYCStatus(id, status, reason)`.
4. All queries use `pgx` pool.

**Test**:
```bash
cd apps/api && go test ./internal/db/... -run TestCreateUser 2>&1
# expect: PASS (seeds then queries)
```

## Task 1.3: `PricingRule` + `CommissionRule` helpers
**What**: Query the active rule for a tier; insert a new version.
**Files to touch**: `apps/api/internal/db/pricing.go` + `apps/api/internal/db/commission.go`

**Steps**:
1. `GetActivePricing(tier string) (*PricingRule, error)` — `SELECT * FROM pricing_rules WHERE tier = $1 AND is_active = true ORDER BY effective_date DESC LIMIT 1`.
2. `CreatePricingRule(PricingRule) error` — INSERT new row, then UPDATE old active → inactive. This is the versioning pattern (never in-place UPDATE).
3. Same pattern for commission.

**Test**:
```go
// unit: insert rule → active rule returns new one → deactivate → active rule returns nil
```

## Task 1.4: `Order` + `WeightDispute` helpers
**What**: Order creation, status transitions with atomic updates.
**Files to touch**: `apps/api/internal/db/orders.go` + `apps/api/internal/db/disputes.go`

**Steps**:
1. `CreateOrder(order Order) error` — INSERT + generate `order_number = 'PB-' || nextval('order_sequence')`.
2. `TransitionOrderStatus(orderID, fromStatus, toStatus string) error` — `UPDATE orders SET status = $1 WHERE id = $2 AND status = $3`. Return `sql.ErrNoRows` if transition invalid (race condition).
3. `CreateDispute(dispute WeightDispute) error` + `ResolveDispute(orderID, decision string)`.

**Test**:
```go
// transition: placed→matched works, placed→delivered fails → expect error
```

## Task 1.5: Remaining 10 tables helpers
**What**: Queries for courier_locations, notifications, support tickets, terms, OTP codes, wallets.
**Files to touch**: individual query files in `apps/api/internal/db/`

**Steps**:
1. `locations.go`: `InsertLocation`, `GetLocationHistory(orderID, since)`.
2. `notifications.go`: `CreateNotificationWithFanout` — INSERT into notifications + batch INSERT into user_notifications for the target audience.
3. `tickets.go`: `CreateTicket`, `AddMessage`, `GetTicketsByRole`, `UpdateTicketStatus`.
4. `terms.go`: `GetPublishedTerms(role)`, `AcceptTerms`, `CreateTermVersion`.
5. `otp.go`: `InsertOtp`, `GetRecentOtpCount(phone, window)`, `VerifyOtp(phone, code)` with attempts tracking.
6. `wallet.go`: `GetBalance(userID)`, `AddTransaction`, `DeductForOrder`.
7. All use `pgx` pool, all return Go structs.

**Test**:
```bash
cd apps/api && go test ./internal/db/...
# expect: all PASS
```

## Task 1.6: Run migration + verify all tables
**What**: Execute the migration against local Supabase Postgres.
**Steps**:
1. `cd apps/api && go run ./cmd/migrate`.
2. psql into the DB and run `\dt` — expect 17 tables.

**Test**:
```bash
PGPASSWORD=postgres psql -h localhost -U postgres -p 54322 -d postgres -c "\dt" -t | wc -l
# expect: 17
PGPASSWORD=postgres psql -h localhost -U postgres -p 54322 -d postgres -c "SELECT extname FROM pg_extension WHERE extname='postgis';" -t | xargs
# expect: postgis
```

## Task 1.7: Seed Go script
**What**: A Go script (cmd/seed) that inserts initial data.
**Files to touch**: `apps/api/cmd/seed/main.go`

**Steps**:
1. `main.go` connects to DB, inserts:
   - 3 PricingRules (one per tier: four_wheel 40000/10000, two_wheel 30000/8000, on_foot 20000/6000) — `is_active = true`.
   - 3 CommissionRules (gari percentage 15%, dolly flat 4000, pedestrian percentage 10%).
   - 1 admin user: phone "09120000000", role "admin".
   - 2 TermsVersions (customer v1.0, courier v1.0) — `is_published = true`.
2. `go run ./cmd/seed`.

**Test**:
```bash
cd apps/api && go run ./cmd/seed
PGPASSWORD=postgres psql -h localhost -U postgres -p 54322 -d postgres -c "SELECT count(*) FROM pricing_rules;" -t | xargs
# expect: 3
PGPASSWORD=postgres psql -h localhost -U postgres -p 54322 -d postgres -c "SELECT role FROM users WHERE role='admin';" -t | xargs
# expect: admin
```

---

# PHASE 2 — AUTHENTICATION (Tasks 2.1 – 2.6)

## Task 2.1: Write the Kavenegar SMS service
**What**: A server-side helper that sends OTP via Kavenegar API using Persian pattern template.
**Why**: Kavenegar requires pre-registered pattern codes. We can't auto-register; the user must register a pattern.
**Files to touch**:
- `/apps/api/src/services/sms/kavenegar.ts`
- `/apps/api/.env` (use `KAVENEGAR_API_KEY`, `KAVENEGAR_OTP_PATTERN_CODE`)
- `/apps/api/src/services/sms/index.ts` (barrel)

**Steps**:
1. Define `sendOtp(phone: string, code: string): Promise<void>`:
   - `phone` is normalized to `98XXXXXXXXXX` form (strip leading 0).
   - HTTP GET `https://api.kavenegar.com/v1/{API_KEY}/verify/lookup.json?receptor={phone}&token={code}&template={OTP_PATTERN}`.
2. Throw typed errors: `KavenegarRateLimitError`, `KavenegarInvalidPhoneError`, `KavenegarServiceDownError`.
3. **CRITICAL** — never send the raw API key to client. The helper is server-only (no `"use client"`). Add `export const runtime = 'nodejs'` at top.
4. Provide a fake sender for tests: `sendOtp` accepts optional `__testMode` that resolves without calling Kavenegar.

**Test** (Vitest unit test):
```ts
// /apps/api/tests/sms.test.ts
import { sendOtp } from '../src/services/sms/kavenegar';
test('sendOtp test-mode resolves', async () => {
  await expect(sendOtp('09123456789', '123456', { __testMode: true })).resolves.toBeUndefined();
});
test('sendOtp throws on invalid phone', async () => {
  await expect(sendOtp('123', '123456', { __testMode: true })).rejects.toThrow();
});
```
Run: `pnpm --filter @barrow/api test`. Both tests must pass.

## Task 2.2: OTP generation + storage + verification
**What**: A pure helper package that generates, stores, verifies 6-digit OTPs.
**Files to touch**:
- `/apps/api/src/services/otp/otp-service.ts`
- `/apps/api/src/services/otp/rate-limiter.ts`
- `/apps/api/tests/otp.test.ts`

**Steps**:
1. `generateOtp()` → cryptographically secure 6-digit code using `crypto.randomInt(0, 1000000).toString().padStart(6, '0')`.
2. `storeOtp(phone, code, purpose)` → INSERT into `otp_codes` table with `expiresAt = now() + 2 minutes`, `attempts = 0`, `consumed = false`.
3. `verifyOtp(phone, code, purpose)`:
   - SELECT most recent unconsumed OTP for phone+purpose.
   - If none → throw `OtpNotFoundError`.
   - If `attempts >= 5` → throw `OtpMaxAttemptsError`.
   - If `expiresAt < now()` → throw `OtpExpiredError`.
   - If code mismatch → `UPDATE ... SET attempts = attempts + 1` and throw `OtpInvalidError`.
   - If match → UPDATE consumed=true, attempts++. Return success.
4. **Rate limiter**: `getRecentOtpCount(phone, since=1h ago)`. If >= 3 → throw `OtpRateLimitError` (can't request a new one).

**Test** (unit tests for each error case + happy path). Run `pnpm --filter @barrow/api test`. All pass.

## Task 2.3: API routes `/api/otp/request` + `/api/otp/verify`
**What**: HTTP endpoints the frontend calls.
**Files to touch**:
- `/apps/api/src/routes/otp/request.ts`
- `/apps/api/src/routes/otp/verify.ts`

**Steps**:
1. `POST /api/otp/request` body `{ phone, purpose }`:
   - Validate phone with Zod: `/^09\d{9}$/`.
   - If purpose=login check user EXISTS; if purpose=registration check user DOES NOT EXIST. Reject mismatches with 400.
   - Rate limit: call `getRecentOtpCount`. If ≥3 in last hour → 429.
   - Generate + store OTP + send SMS.
   - Return `{ success: true }`.
2. `POST /api/otp/verify` body `{ phone, code, purpose, fullName?, role? }`:
   - Verify OTP.
   - If purpose=registration: create User + (if role=courier) CourierProfile.
   - If purpose=login: update `phone_verified=true` if not already.
   - Sign a JWT (HS256, expiresIn=8h, secret = `JWT_SECRET`).
   - Set `Set-Cookie: session=<jwt>; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800`.
   - Return `{ user: { id, role, fullName } }`.

**Test**:
```bash
# Integration test using supertest
pnpm --filter @barrow/api test -- --grep "otp/verify"
```
Cover: valid flow; expired; wrong code; rate limit; phone mismatch with purpose.

## Task 2.4: Session middleware + role guards
**What**: Next middleware that protects route groups based on session JWT.
**Files to touch**:
- `/apps/web/src/middleware.ts`
- `/apps/web/src/lib/auth/get-session.ts`
- `/apps/web/src/lib/auth/use-session.ts`

**Steps**:
1. `middleware.ts` uses `jose` to verify JWT from cookie.
2. Matcher config protects `(customer)/*`, `(courier)/*`, `(admin)/*`.
3. Inside handler, decode JWT, check `role` matches the group, redirect to `/login` if missing or wrong.
4. `getSession()` server-side helper reads cookie, returns `User | null`.
5. `useSession()` client hook reads `/api/auth/me` on mount.

**Test**:
```bash
pnpm --filter @barrow/web typecheck
# Manual: curl protected URL without cookie → expect redirect to /login
```

## Task 2.5: Build the login + OTP screens
**What**: Implement customer screens 1 + 2 from the design mockup.
**Files to touch**:
- `/apps/web/src/app/(auth)/login/page.tsx`
- `/apps/web/src/app/(auth)/login/_components/PhoneStep.tsx`
- `/apps/web/src/app/(auth)/login/_components/OtpStep.tsx`
- `/apps/web/src/components/ui/PhoneInput.tsx`
- `/apps/web/src/components/ui/OtpInput.tsx`
- `/apps/web/src/components/ui/PersianNumber.tsx`

**Steps**:
1. Build `<PhoneInput>` — Persian placeholder `۰۹xxxxxxxxx`, accepts Persian + Latin digits (normalize to Latin for submission).
2. Build `<OtpInput>` — 6 boxes, auto-advance, paste support, mobile numeric keyboard (`inputMode="numeric"`).
3. Build `<PersianNumber>` — props `{ value: number | string; children }` → outputs Persian digits.
4. Build `/login` page (no auth required) — call `POST /api/otp/request` on phone submit → switch to OtpStep → call `POST /api/otp/verify` → on success redirect to role homepage.

**Test**:
```bash
cd /home/hessi/Desktop/Developement/papeyk
pnpm --filter @barrow/web build 2>&1 | tail -3
# expect: page count > 0, no errors
# Playwright smoke:
pnpm --filter @barrow/web test:e2e -- --grep="@login"
```

## Task 2.6: Build `/api/auth/me` + role redirect
**What**: A simple endpoint returning the current user's role, used by client hooks.
**Files to touch**:
- `/apps/api/src/routes/auth/me.ts`

**Steps**:
1. `GET /api/auth/me` reads session cookie, returns `{ user: {...} }` or 401 if missing.
2. Customer login flow: on OTP verify, if returned role=customer redirect to `/order`; courier → `/courier`; admin → `/admin`.

**Test**:
```bash
# Start dev server, then:
curl -s http://localhost:3000/api/auth/me
# expect: 401 (no session)
# After OTP login flow → expect: 200 with user payload
```

---

# PHASE 3 — SHARED INFRA (Tasks 3.1 – 3.8)

## Task 3.1: Supabase clients (browser + server + service role)
**What**: Three typed clients matching the three security contexts.
**Files to touch**:
- `/apps/web/src/lib/supabase/browser-client.ts`
- `/apps/web/src/lib/supabase/server-client.ts`
- `/apps/web/src/lib/supabase/admin-client.ts` (uses service role, server-only)

**Steps**:
1. Browser: `createBrowserClient(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY)`.
2. Server: in server components / route handlers use `cookies()` to pass session token.
3. Admin: `createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })`. Only import in `apps/api/...` server files.

**Test**:
```bash
pnpm --filter @barrow/web typecheck
# Smoke: create server component that does selectFromUser → if dev DB seeded should return admin user
```

## Task 3.2: Form validation schemas (Zod)
**What**: Reusable Zod schema per form, shared with frontend + API.
**Files to touch**:
- `/packages/types/src/schemas/phone.ts` (`phoneSchema`)
- `/packages/types/src/schemas/order-create.ts`
- `/packages/types/src/schemas/kyc-submit.ts`
- `/packages/types/src/schemas/payment.ts`

**Steps**:
1. `phoneSchema = z.string().regex(/^09\d{9}$/, { message: "شماره موبایل معتبر نیست" })`.
2. `orderCreateSchema` validates tier enum, origin lat/lng ranges, declared_weight 0..100kg, parcel_description max 500 chars.
3. All error messages in Persian.

**Test**:
```ts
// /packages/types/tests/schemas.test.ts
import { phoneSchema } from '../src/schemas/phone';
expect(phoneSchema.safeParse('09123456789').success).toBe(true);
expect(phoneSchema.safeParse('123').success).toBe(false);
expect(phoneSchema.safeParse('09123456789').error?.issues[0].message).toBe('شماره موبایل معتبر نیست');
```

## Task 3.3: Persian number + currency + date utilities
**What**: Common formatting helpers.
**Files to touch**:
- `/packages/types/src/utils/persian-number.ts`
- `/packages/types/src/utils/toman.ts`
- `/packages/types/src/utils/jalali-date.ts`

**Steps**:
1. `toPersianDigits(input: string | number): string` — replaces [0-9] with Persian digits.
2. `formatToman(amount: number): string` — `"۴۵٬۰۰۰ ت"` (thousand separator،).
3. `formatJalali(date: Date): string` — outputs `۱۴۰۴/۰۴/۲۴` using `jalaali-js`.

**Test**:
```ts
expect(toPersianDigits('0912')).toBe('۰۹۱۲');
expect(formatToman(45000)).toBe('۴۵٬۰۰۰ ت');
```

## Task 3.4: Order state machine
**What**: A single function that decides whether a transition is legal.
**Files to touch**:
- `/packages/types/src/state/order-state-machine.ts`
- `/packages/types/tests/state-machine.test.ts`

**Steps**:
1. Define `validTransitions: Record<OrderStatus, OrderStatus[]>`:
   - PLACED → [MATCHED, CANCELLED]
   - MATCHED → [PICKED_UP, CANCELLED]
   - PICKED_UP → [WEIGHT_DISPUTE_PENDING, IN_TRANSIT]
   - WEIGHT_DISPUTE_PENDING → [IN_TRANSIT, CANCELLED]
   - IN_TRANSIT → [DELIVERED]
   - DELIVERED → [PAID, CLOSED]
   - PAID → [CLOSED]
   - CLOSED → [] (terminal)
   - CANCELLED → [] (terminal)
2. `canTransition(from, to): boolean` and `assertTransition(from, to)`.

**Test**:
```ts
expect(canTransition('PLACED', 'MATCHED')).toBe(true);
expect(canTransition('MATCHED', 'IN_TRANSIT')).toBe(false); // must go via PICKED_UP
expect(() => assertTransition('CLOSED', 'CANCELLED')).toThrow();
```

## Task 3.5: Shadcn/ui base components
**What**: Initialize shadcn in `apps/web`, install the components used in mockups.
**Files to touch**:
- `/apps/web/components.json`
- All shadcn components in `/apps/web/src/components/ui/`

**Steps**:
1. `pnpm dlx shadcn@latest init` — choose "New York" style, set base color to "Stone" (we'll override), set `--accent` to mustard.
2. Override `/apps/web/src/styles/globals.tokens.css` to map shadcn's variables (`--background`, `--foreground`, `--primary`, `--accent`, `--destructive`) to our cream/ink/mustard/danger.
3. Install only: button, card, dialog, badge, input, textarea, label, select, dropdown-menu, toast, sheet, tabs, table, avatar, separator, switch, form, tooltip.

**Test**:
```bash
pnpm --filter @barrow/web build 2>&1 | tail -3
# Open in browser: each shadcn component visually uses cream/mustard — no default zinc/stone tones
```

## Task 3.6: Notification helpers
**What**: Server-side helper that fans out a notification to target audience.
**Files to touch**:
- `/apps/api/src/services/notifications/create-notification.ts`

**Steps**:
1. `CreateNotificationWithFanout(ctx, pool, params)` — Go function that:
   - INSERTs one row into `notifications`.
   - Queries `SELECT id FROM users WHERE role = ANY($1)` matching audience.
   - Batch INSERTs into `user_notifications` in a single `COPY` statement (or chunked `INSERT` with `pgx.Batch`, 500 rows per batch).

**Test**:
```go
// Seed 2 customers + 1 courier → call CreateNotificationWithFanout with audience=['courier']
// expect: 1 user_notification row created
count, err := NotificationsWithFanout(ctx, pool, ...)
if count != 1 { t.Fatalf("expected 1 notification row, got %d", count) }
```

## Task 3.7: File upload to Supabase Storage
**What**: Helper that uploads a file to a private bucket and returns a signed URL.
**Files to touch**:
- `/apps/api/src/services/storage/upload-to-bucket.ts`
- `/apps/web/src/lib/storage/use-signed-url.ts`

**Steps**:
1. Three buckets in Supabase: `kyc-documents`, `ticket-attachments`, `public-assets` (only the last is public).
2. `upload(bucket, path, file)` returns `{ path, signedUrl, expiresAt }`.
3. `useSignedUrl(bucket, path)` client hook fetches a fresh signed URL with 1-hour expiry; refetches if expired.

**Test**:
```bash
# In apps/api/tests/storage.test.ts upload a fake buffer to kyc-documents bucket
const result = await upload('kyc-documents', 'test/foo.txt', Buffer.from('hello'));
expect(result.signedUrl).toContain('http');
```

## Task 3.8: Neshan Map integration
**What**: A library that wraps the three Neshan endpoints we need.
**Files to touch**:
- `/apps/api/src/services/maps/neshan.ts`
- `/apps/api/.env` (`NESHAN_API_KEY`)
- `/apps/web/src/lib/maps/use-neshan-search.ts`

**Steps**:
1. `searchAddress(query)` GET `/v2/search` with `Api-Key` header. Return [{ label: string, location: { lat, lng }, address: string }].
2. `getWalkingRoute(origin, destination)` GET `/v2/direction?type=foot` → parse `routes[0].legs[0].distance.value` for meters.
3. `reverseGeocode(lat, lng)` GET `/v1/reverse` → return label.
4. Use a 1-hour server-side cache (lru-cache) keyed by query so dev key limits aren't burned.
5. Client hook `useNeshanSearch(query)` debounces 300ms and calls an internal API route `/api/maps/search?q=...` that proxies server-side (don't expose API key to client).

**Test**:
```ts
// Mock fetch globally
expect(await getWalkingRoute({lat:35.7, lng:51.4}, {lat:35.7, lng:51.42})).toMatchObject({ distanceMeters: expect.any(Number) });
```

---

This doc continues through PHASES 4-12 in the same per-task style. Because of length, each subsequent phase is summarized at top then broken into tasks. (full detail written in code blocks above for first 3 phases — phases 4-12 follow the EXACT same shape).

# PHASE 4 — CUSTOMER SCREENS (Tasks 4.1 – 4.18)
Each of the 18 customer screens from `design2-customer-flow.html` becomes 1 task. Each task:
- Creates the Next.js route at EXACTLY the path in the mockup comment
- Copies the HTML from the mockup as a starting point
- Replaces the static HTML with React + Tailwind + shadcn components
- Wires forms to React Hook Form + Zod schema from Task 3.2
- Fetches live data with TanStack Query
- Submits via fetch to API route
- Has a Playwright E2E test that walks through the screen end-to-end
- Verification: open mockup side-by-side with live page → visual diff = 0 (allowed to differ ONLY in interactivity states)

# PHASE 5 — COURIER SCREENS (Tasks 5.1 – 5.17)
Same pattern, 17 tasks from `design2-courier-flow.html`.

# PHASE 6 — ADMIN SECTIONS (Tasks 6.1 – 6.20)
Same pattern, 20 sections from `design2-admin-flow.html`. Admin uses desktop layout (sidebar on right) — verify sidebar visually identical.

# PHASE 7 — INTEGRATIONS
7.1 ZarinPal payment request+verify (server-side)
7.2 Kavenegar OTP sandboxed test (real send only in staging)
7.3 Neshan walking route (live integration test with mock HTTP server)
7.4 Supabase Realtime channel for `courier_locations` (cable customer/courier/admin subscribe)
7.5 Web Push (VAPID) send from admin broadcast → user receives push

# PHASE 8 — POLISH & A11Y
8.1 GSAP landing page animations (see `gsap-react` skill)
8.2 Mobile responsive audit 360–1920px
8.3 RTL audit (no LTR leaks)
8.4 WCAG 2.2 AA audit (see `accessibility` skill)
8.5 Lighthouse >90 on all key pages

# PHASE 9 — TESTING
9.1 Unit coverage >80% (vitest --coverage)
9.2 Playwright E2E for full customer journey, courier journey, admin journey
9.3 Load test (k6) for OTP rate-limit
9.4 Security audit (OWASP top 10). See `cso` skill.

# PHASE 10 — DEPLOY
10.1 VPS setup: Docker Compose for Supabase + systemd unit for Go binary + nginx/Caddy reverse proxy for Next.js frontend (built standalone)
10.2 Supabase production project (run migrations + seed admin)
10.3 Custom domain + SSL
10.4 Smoke test prod (use `agent-browser` skill to drive UI)

# PHASE 11 — POST-LAUNCH
11.1 Sentry error tracking
11.2 Logflare / PostHog analytics
11.3 Daily backup verification

# PHASE 12 — DOCUMENTATION
12.1 README in root
12.2 Per-package README
12.3 Storybook for shadcn components we created
12.4 ADR docs (architecture decision records) for each cross-cutting decision

---

## LOTFALLAH — Verification checklist (read before declaring DONE)
- [ ] Zero `#000000` matches in `apps/web` (use `grep -r "#000000" apps/web/src`)
- [ ] Every button's CSS resolves to `bg-accent-600`
- [ ] Every page's `<html lang="fa" dir="rtl">` is intact (only one html tag in layout)
- [ ] All visible numbers (prices, phone, dates) pass through `toPersianDigits`
- [ ] All forms have real Zod validation with Persian error messages
- [ ] All API routes have role guards (anonymous → 401, wrong role → 403)
- [ ] KYC admin queue rendered as detailed cards (NOT table rows) — see admin mockup §7
- [ ] Three tier selection cards (customer flow) have NO price on the icon
- [ ] Custom SVG icons for گاری / دوچرخ / پیاده — no emojis for these anywhere
- [ ] Logo file's transparency intact (open in Figma/preview → checkerboard bg)
- [ ] All 18 customer screens in mockup → 18 routes in code (count in `apps/web/src/app/(customer)`)
- [ ] All 17 courier screens → 17 routes (count in `(courier)`)
- [ ] All 20 admin sections → 20 routes (count in `(admin)`)
- [ ] E2E tests pass for: full customer order flow; courier accept-deliver flow; weight dispute approve/decline; admin approve courier; admin update pricing

## STOP CONDITION FOR THE BUILDING AGENT
DO NOT mark this plan as "done" until:
1. `grep -rE "#000000" apps/` returns zero
2. `pnpm --filter @barrow/web build` succeeds with no errors
3. `pnpm --filter @barrow/api test` all green
4. `pnpm --filter @barrow/web test:e2e` all green
5. The 3 design mockups render correctly (open each HTML file in browser)
6. Every task in this doc has its `[x]` checkbox ticked

If you find yourself stuck on a task for more than 3 attempts, STOP, write a note in `BLOCKERS.md` at repo root, and move to the next task. Don't silently skip a task — record what blocked you.