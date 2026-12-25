# Phase 4a spike — per-segment congestion for Snapp-like traffic coloring

> History. This plan was written when Neshan supplied search and routing. The map service is now OpenStreetMap (tiles, search and routing through our own API).

**GATE: FAIL**

No callable provider returns a real per-segment congestion / traffic-level field we can map to green/orange/red on the active route. Ship Phases 1–3 only; do **not** implement Phase 4b/4c.

---

## 1. How `NESHAN_API_KEY` is loaded

Source: `apps/api/internal/services/maps/neshan.go` → `neshanGet()`:

1. `os.Getenv("NESHAN_API_KEY")`
2. Fallback: `os.Getenv("NEXT_PUBLIC_NESHAN_API_KEY")`
3. Sent as HTTP header `Api-Key`
4. Base URL: `https://api.neshan.org` + path (`/v2/direction`, `/v2/search`, `/v1/reverse`)

Current parser only keeps leg `distance` / `duration` + `overview_polyline` points. It never looks for congestion (because none appears in responses).

---

## 2. Key presence (values redacted — present/absent only)

| Location | `NESHAN_API_KEY` | `NEXT_PUBLIC_NESHAN_API_KEY` | `MAPIR_KEY` |
|----------|------------------|------------------------------|------------|
| Process env | absent | absent | absent |
| `apps/api/.env` | absent | absent | absent |
| `apps/web/.env.local` | absent | **present** | absent |
| `apps/web/.env.example` | **present** (example) | **present** (example) | **present** (example; unused in code) |
| `~/.config/barrow/` (`as-root`, `root.env`) | absent | absent | absent |

Notes:

- Web key (`NEXT_PUBLIC_…` in `.env.local`) calls to `/v2/direction` and `/v4/direction` return **HTTP 483** (`ApiKeyTypeError` — wrong key type for routing).
- Example **service** `NESHAN_API_KEY` from `.env.example` returns **HTTP 200** for routing and was used for structure inspection below.
- `MAPIR_KEY` exists only as an unused example; plan already says do not rely on it.

---

## 3. Live Neshan direction probe (Tehran sample)

Sample: origin `35.6997,51.3381` → dest `35.7010,51.3915` (Azadi → Enghelab corridor).

| Call | HTTP | Per-step congestion / traffic / speed field? |
|------|------|-----------------------------------------------|
| `/v2/direction?type=car` (service key) | 200 | **No** |
| `/v2/direction?type=foot` (service key) | 200 | **No** |
| `/v4/direction?type=car` (service key) | 200 | **No** |
| `/v4/direction?type=motorcycle` (service key) | 200 | **No** |
| Same paths with web `NEXT_PUBLIC` key | 483 | N/A |

Deep key walk over successful JSON: unique keys were only navigation/geometry/ETA fields  
(`routes`, `overview_polyline`, `points`, `legs`, `summary`, `distance`, `duration`, `value`, `text`, `steps`, `name`, `instruction`, `maneuver`/`type`/`modifier`, `polyline`, `start_location`, `bearing_after`).  
**No** `congestion`, `traffic`, `speed`, `delay`, `jam`, `color`, `level`, `flow`, or annotations.

Official Neshan routing docs (`/v4/direction`) match this: traffic is used to **choose route / ETA**, not to expose a per-segment congestion enum. Documented `step` fields have no traffic color.

### Redacted sample structure (`/v2/direction` car — same shape for foot)

```json
{
  "routes": [
    {
      "overview_polyline": { "points": "<encoded polyline>" },
      "legs": [
        {
          "summary": "…",
          "distance": { "value": 4899.0, "text": "…" },
          "duration": { "value": 415.0, "text": "…" },
          "steps": [
            {
              "name": "…",
              "instruction": "…",
              "distance": { "value": 148.0, "text": "…" },
              "duration": { "value": 16.0, "text": "…" },
              "maneuver": "depart",
              "polyline": "<encoded polyline>",
              "start_location": ["<lng>", "<lat>"]
            }
          ]
        }
      ]
    }
  ]
}
```

### Redacted sample structure (`/v4/direction` car)

Same nesting; step replaces `maneuver` with `type` / `modifier` / `bearing_after`. Still **no congestion field**.

---

## 4. OSRM annotations on current endpoint

Source: `apps/api/internal/services/routing/osrm.go`

- Endpoint today: `https://routing.openstreetmap.de/routed-foot/route/v1/walking/{lng,lat};{lng,lat}`
- Params today: `geometries=geojson`, `overview=full` — **no** `annotations`

Probe with `annotations=speed,duration,distance` (same host/profile): **HTTP 200**, leg includes:

```json
"annotation": {
  "distance": ["<float per geometry edge>", "…"],
  "duration": ["…"],
  "speed": ["…"]
}
```

So **yes**, we can get per-edge **static/profile speed** (and duration/distance) from the current OSRM foot service if we add the query param.

**Caveat (gate-critical):** relative / profile speed ≠ live traffic congestion. Walking profile speeds (~1.2 m/s samples) cannot drive Snapp-like car traffic colors. Do not treat this as a PASS for Phase 4.

---

## 5. GATE decision

| Criterion | Result |
|-----------|--------|
| Real per-segment congestion field from a provider we can call | **Missing** |
| Neshan car/foot/v4 expose congestion on steps | **No** (confirmed live + docs) |
| Map.ir keyed and callable for segment traffic | **No** (example key only, unused) |
| OSRM `annotations=speed` usable as live traffic | **No** (profile speed only) |

**FAIL** — stop Phase 4 UI/API work. Document gap here; continue Phases 1–3 only.

If a future commercial product (Neshan traffic tile/layer, Map.ir traffic, or self-hosted traffic-aware router) returns an explicit segment congestion enum or equivalent, re-run this spike before coding 4b/4c.
