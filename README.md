# Barrow — Piade Bar (پیاده بار)

A two-sided, on-demand delivery marketplace for **non-motorized couriers**
(hand cart, 2-wheel cart, on foot), built for the Iranian market: Persian UI,
RTL, Iranian SMS/payment providers and OpenStreetMap maps. Three roles — customer, courier, admin.

Production: <https://ai-barrow.ir>

## Architecture

```
browser ─TLS─> Caddy (ai-barrow.ir)
                 ├─ /relay/*  → 127.0.0.1:8090   SMS relay (Python, /opt/sms-relay)
                 └─ /*        → 127.0.0.1:3000   Next.js 15 (barrow-web.service)
                                                   └─ /api/* → 127.0.0.1:8080
                                                               Go API (barrow-api.service)
                                                               └─ Postgres 16 (db `barrow`)
```

The browser never calls the Go API directly: every page uses Next.js route
handlers under `apps/web/src/app/api/*` as a BFF proxy, and the session is a
JWT cookie (`JWT_SECRET`, shared by both services).

## Layout

| Path | What it is |
|------|------------|
| `apps/api` | Go 1.23 API (chi): auth/OTP, orders, courier KYC/vehicles, payments, wallet, referral, support, admin, SSE |
| `apps/web` | Next.js 15 App Router: customer, courier and admin surfaces + `/api` BFF |
| `packages/config` | Design tokens and the Tailwind preset |
| `packages/types` | Shared zod schemas, pricing/quote helpers, order state machine (vitest) |
| `packages/ui` | Reserved for shared UI primitives (currently empty) |
| `scripts` | `deploy.sh`, archived one-off scripts |
| `plans`, `docs` | Map redesign plans and the trust & safety design spec |

## Local development

```bash
pnpm install
pnpm dev                                   # turbo: web + config watchers

cd apps/api
export DATABASE_URL=postgresql://barrow:...@127.0.0.1:5432/barrow?sslmode=disable
go run ./cmd/server                        # :8080
```

Environment variables are documented in `apps/web/.env.example`. In production
they live in `/etc/barrow/api.env` and `/etc/barrow/web.env` (mode 0600).

Database migrations are plain SQL in `apps/api/internal/migrations`:

```bash
cd apps/api
go run ./cmd/migrate      # applies every *.up.sql not yet in schema_migrations
```

Apply new migrations **before** starting a new API build. `UPLOAD_DIR` is
required. Integration tests run with `TEST_DATABASE_URL` pointing at a
disposable database (its `public` schema is dropped and rebuilt).

## Build & test

```bash
pnpm build                 # turbo build (Next.js production build)
pnpm typecheck             # tsc across packages
pnpm lint

cd apps/api && go test ./... && go vet ./...
pnpm --filter @barrow/types test          # 39 unit tests
pnpm --filter @barrow/web test:e2e        # Playwright; needs a running server + seeded data
```

## Deploy

```bash
./scripts/deploy.sh                  # clean tree required
./scripts/deploy.sh --allow-dirty    # deploy the working tree
```

The script builds both apps first, swaps artifacts only after a successful
build, restarts `barrow-api` and `barrow-web`, and waits for both health checks.
Rollback artifacts: `apps/api/build/api.prev`, `apps/web/.next-prev`.

Migrations are **not** applied automatically — run `go run ./cmd/migrate` from
`apps/api` when the schema changes.

## Operations

- Health: `curl http://127.0.0.1:8080/api/health` → `status`, plus
  `maps.{photon,nominatim,valhalla,osrm}.available/reason` (map provider
  circuit breakers). Tile providers: `curl http://127.0.0.1:3000/api/maps/health`.
- Logs: `journalctl -u barrow-api -f`, `journalctl -u barrow-web -f`.
- Uploads (KYC documents, avatars): `/opt/barrow/apps/api/data/uploads`.
  **Personal data — never commit, never copy off-host without a reason.**
- Backups: `/root/barrow-backups/<timestamp>/` (DB dump + source tarball).
- SMS relay: `systemctl status sms-relay`, exposed at `https://ai-barrow.ir/relay/*`.

## Known limitations

- **Maps use public OpenStreetMap services** (no keys, no SLA). Each function
  has a fallback: vector tiles (OpenFreeMap) → OSM raster → OSM France raster;
  walking routes Valhalla → OSRM; search and reverse geocoding Photon →
  Nominatim (search only when the user presses Enter or the retry button, as
  its policy forbids autocomplete). Tiles and labels are fetched by the web
  server and cached in memory. Set `MAPS_USER_AGENT`; at higher traffic,
  self-host and point the `MAPS_*_URL` variables at it (`apps/web/.env.example`).
- **Payments are live** (`ZARINPAL_LIVE=true`). Test with care. The mode must be
  set explicitly (`ZARINPAL_LIVE=true|false`), otherwise payments return 503.
- **Refunds are manual**: cancelled paid orders and overpayments open a
  `refund` support ticket; an admin returns the money and resolves it.
- **Paying an order from the wallet is disabled.**
- **KYC is manual** — an admin approves documents in `/admin/kyc`.
- No native apps; the product is a PWA.
