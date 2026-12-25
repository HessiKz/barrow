# Plan: Snapp-like Map Redesign (Barrow)

> History. This plan was written when Neshan supplied search and routing. The map service is now OpenStreetMap (tiles, search and routing through our own API).

Goal: make the in-app map read like Snapp — quiet basemap, bold dual-stroke route, simple pins, camera framed for the sheet, optional traffic coloring on the active path.

Scope first: courier order detail + shared `Map` (order create / track inherit automatically).

---

## Phase 0 — Documentation Discovery (done)

### Sources consulted
- `/root/papeyk/apps/web/src/components/shared/Map.tsx` — Leaflet map, fit/orient, pin + polyline styles
- `/root/papeyk/apps/web/src/app/(courier)/courier/orders/[id]/page.tsx` — courier overview consumer
- `/root/papeyk/apps/web/src/app/api/maps/{direction,search,tiles}/…` — Next BFF
- `/root/papeyk/apps/api/internal/handlers/maps.go` — `WalkingRoute`, `SearchAddress`
- `/root/papeyk/apps/api/internal/services/routing/osrm.go` — live display routing
- `/root/papeyk/apps/api/internal/services/maps/neshan.go` — Neshan search + create-order distance
- `/root/papeyk/project-spec.md` §1.2 / §4.1 — prefer Neshan (not Google)

### Allowed APIs (exist today)

| API | Signature / shape | Source |
|-----|-------------------|--------|
| `GET /api/maps/direction` | query: `originLat,originLng,destLat,destLng` → `{ distanceMeters, durationSec, coords: [lat,lng][] }` | web proxy → Go → **OSRM foot** |
| `GET /api/maps/search` | → Neshan `/v2/search` | web + Go |
| `GET /api/maps/tiles/{z}/{x}/{y}` | proxies Carto Voyager → OSM | web only |
| `Map` props | `polyline`, `fitTight`, `orientRouteHorizontal`, `fitPaddingBottom`, `maxFitZoom`, `interactive`, `showRouteChip`, markers | `Map.tsx` |
| Neshan nav deep links | `neshanNavigateUrl`, `baladPlaceUrl` | `nav-links.ts` |

### Reality check vs Snapp
- Snapp uses a **quiet styled basemap**, **white casing + brand stroke**, **tiny pins**, **camera padding under header/sheet**, and **traffic-colored path segments** (car).
- Barrow today: Carto Voyager tiles, dual polyline already (`#fff` 8 + `#1677bb` 5), CSS **rotate+scale** orientation, **no traffic**, ETA often `distance/80` not `durationSec`.
- **Traffic gap:** OSRM public foot endpoint has no congestion. Neshan direction used for create-order does not expose segment congestion in our parser. True Snapp traffic needs a provider that returns per-segment congestion (Neshan/Map.ir commercial driving, or OSRM `annotations=speed` as a weak proxy). Do not invent a traffic API.

### Anti-patterns (do not)
- Do not invent `/api/maps/traffic` without a real upstream.
- Do not keep CSS `orientRouteHorizontal` if targeting Snapp look — Snapp does not rotate the city under the route.
- Do not put Mapbox assumptions in code (not in repo).
- Do not rely on `MAPIR_KEY` (declared in `.env.example`, unused).

---

## Phase 1 — Snapp visual chrome (no traffic)

**What:** Make the map *look* like Snapp without new backend fields.

1. **Basemap hush** — In `Map.tsx` / tile proxy:
   - Prefer a lighter/quieter raster (keep Carto Voyager or switch to Carto Positron / light variant if reachable in IR).
   - Optional CSS on `.leaflet-tile-pane`: slight desaturate + brightness so route pops (Snapp trick).
2. **Route stroke** — Keep dual polyline; tune to Snapp ratios:
   - Casing: white/cream, weight ~10–12, opacity ~1
   - Stroke: brand sky `#1677bb`, weight ~5–6
   - Optional soft shadow polyline under casing
3. **Pins** — Smaller origin/dest bubbles (already partly done); Snapp-like: short labels «مبدأ»/«مقصد» or colored dots only on overview; consistent green start / brand end.
4. **Kill decorative clutter on overview** — `showRouteChip={false}` stays; no floating badges on map.

**Copy/adapt from:** existing dual-polyline block in `Map.tsx` (~outline + stroke layers).

**Verify**
- [ ] Courier order map: quiet tiles, thick white casing, brand center line
- [ ] Pins smaller and readable; no route chip
- [ ] Order create + track still render (shared `Map`)

**Anti-pattern:** Do not add heatmap overlay “for traffic” with fake colors.

---

## Phase 2 — Snapp camera (replace CSS orientation)

**What:** Frame the route like Snapp’s trip overview: north-up map, route fitted into the band above the sheet.

1. **Remove / gate `orientRouteHorizontal`** on courier overview (default off for Snapp mode).
2. **Camera padding contract** on courier page:
   - Top pad ≥ header height
   - Bottom pad ≥ fade + sheet overlap (`fitPaddingBottom` tied to real sheet, not magic 32)
   - Side pad generous so pins don’t clip
3. **fitTight** stays, but maxZoom capped so short trips don’t look absurd (~16–17).
4. **No translate/rotate/scale on `.map-root`** for overview — Leaflet tiles stay stable (also fixes flicker class of bugs).

**Docs/refs:** current fit block in `Map.tsx` (`fitBounds` + paddingTopLeft/BottomRight); courier layout `.bx-courier-order-map` height in `globals.css`.

**Verify**
- [ ] Route north-up, centered in map band, pins fully visible
- [ ] No `--map-orient-*` CSS vars on courier overview
- [ ] Hard refresh: no clipped path under header/sheet

**Anti-pattern:** Do not reintroduce CSS rotation to “make path horizontal.”

---

## Phase 3 — Time & motion (Snapp feel)

**What:** Use real duration; soft camera, not jump cuts.

1. Show ETA from `durationSec` (API already returns it) instead of `distanceMeters / 80` on courier sheet + optional chip.
2. Optional one-shot ease: after fitBounds, tiny `flyToBounds`/`panBy` only if `interactive` — overview stays locked/`animate: false` but sheet GSAP stays.
3. Map fade under sheet stays; keep veil for locked overview.

**Verify**
- [ ] Sheet minutes ≈ `Math.round(durationSec/60)` when route loaded
- [ ] Grep shows no courier ETA from `/ 80` on that page

---

## Phase 4 — Traffic-colored path (optional, provider-gated)

**What:** Snapp-style green/orange/red **on the active route only**.

### 4a — Capability spike (must pass before coding UI)
Spike against real credentials:
- Neshan direction (car vs foot): does response include congestion / traffic per step?
- Or Map.ir / other IR provider already keyed?
- Fallback research: OSRM `annotations=duration,speed,distance` on a self-hosted or allowed endpoint (relative slowness ≠ live traffic).

**Gate:** If no per-segment congestion field exists, **stop** and ship Phases 1–3 only. Document the gap.

### 4b — API (only if spike passes)
Extend normalized direction JSON (keep backward compatible):

```json
{
  "distanceMeters": 1234,
  "durationSec": 567,
  "coords": [[lat,lng], ...],
  "legs": [{ "coords": [...], "congestion": "low"|"moderate"|"heavy" }]
}
```

Implement in Go service that actually returns the data; Next proxy stays passthrough.

### 4c — Map render
In `Map.tsx`, if `legs` present: draw N polylines with Snapp palette; else single brand stroke.

**Verify**
- [ ] Spike note checked into `plans/` or PR description
- [ ] With fixture legs: three colors visible
- [ ] Without legs: identical to Phase 1 stroke (no crash)

**Anti-pattern:** Do not hardcode random red/green segments. Do not call Google Directions.

---

## Phase 5 — Verification / polish

1. Visual QA on courier `/courier/orders/[id]`, customer track, order create pickers.
2. Grep guards:
   - no `orientRouteHorizontal` on courier overview (unless explicitly behind flag)
   - no fake `/api/maps/traffic`
   - ETA uses `durationSec`
3. `pnpm build` in `apps/web`; restart `barrow-web`.
4. Iran tile reachability: confirm proxy still serves if Carto blocked (OSM fallback already in tile route).

---

## Suggested execution order

| Order | Phase | Depends on | Risk | Status |
|------:|-------|------------|------|--------|
| 1 | Phase 1 visual chrome | — | Low | **DONE** |
| 2 | Phase 2 camera (drop CSS rotate) | 1 | Medium | **DONE** |
| 3 | Phase 3 duration ETA | — | Low | **DONE** |
| 4 | Phase 4 traffic | Spike pass | High | **FAIL gate** — `plans/01-snapp-map-traffic-spike.md` |
| 5 | Phase 5 verify | 1–3 | — | **DONE** (build + restart) |

## Out of scope
- Rebuilding full Snapp nav turn-by-turn inside Barrow (deep link to Neshan/Balad stays).
- Replacing Leaflet with Neshan JS SDK unless tiles/search require it later.
- Dark-mode map theme.
- Fake per-segment traffic colors without provider fields (Phase 4 blocked).

## Success criteria (Snapp parity bar)
- Quiet map, loud route, tiny pins ✅
- North-up camera framed for sheet ✅
- Real walk duration on UI ✅
- Traffic colors only with real segment data ❌ blocked (no provider field)
