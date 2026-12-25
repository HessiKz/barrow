# Dispatch: offering an order to the best courier

Source: the owner's document "Uber's Dispatch, DISCO, and Driver-Rider Matching" (2026-12-23). This file is the design for this app. It is decided; build it, do not redesign it. If something here is wrong or impossible, stop and report.

## Today and after

Today an order appears in one open list (radar) and the first courier to tap gets it. After this change the app picks the best courier, offers the order to that courier alone for 30 seconds, moves on after a refusal or silence, and only then opens the order to everyone.

## What we take from the document

| Document | Here |
|---|---|
| State machines, atomic reservation, idempotent events (5, 13) | `dispatch_offers` with partial unique indexes: one pending offer per courier and per order |
| Spatial index, ring expansion, freshness (4) | PostGIS GiST index that already exists; rings 1.5, 3, 6, 12 km. No H3 or S2: one server, one database |
| Hard rules before scores (3.2) | SQL filter; a score can never bring back an excluded courier |
| Future supply (6) | A courier about to finish nearby can make an order wait a short time. That courier is never offered a second order while busy |
| Road ETA with a learned correction (7) | Valhalla matrix for the best few, an estimate otherwise, times a correction per vehicle learned from our own trips |
| Batch bipartite matching (9) | Minimum-cost matching on every tick |
| Value of where a trip ends (10) | Small table learned from trips and idle time. Off until there is enough data, and always bounded |
| Simulator (11) | `cmd/dispatchsim`, compares the policies before anything goes live |
| ML pair ranking (8) | **Not built.** The document says to do it only after reliable data exists. Every decision is logged so it can be done later |
| Controlled rollout (18, phase 8) | Mode `off`, `shadow`, `on`. After migration it is `off` |

## Modes

One row in the new table `dispatch_config` (not `app_settings`, which the admin panel shows).
- `off`: exactly today's behaviour. No offers, no hiding of orders.
- `shadow`: decisions are computed and logged with status `shadow`; nobody sees anything and no behaviour changes.
- `on`: everything below.
The mode is read on every tick. Switching from `on` to another mode ends pending offers and opens all searching orders at once.

## Data (migration 027, additive, with a down file, 5 s lock timeout)

`dispatch_config`: single row. `mode` text default `off`, `offer_seconds` 30, `max_rounds` 4, `search_seconds` 120, `hold_seconds` 0, `value_weight` 0, `updated_at`.

`order_dispatch`: `order_id` PK, `phase` (`searching`, `open`), `rounds`, `held_s` (total time held), `hold_courier_id`, `next_attempt_at`, `search_started_at`, `opened_at`, `open_reason`, timestamps.

`dispatch_offers`: `id`, `order_id`, `courier_id`, `round`, `status` (`pending`, `accepted`, `declined`, `expired`, `cancelled`, `released`, `shadow`), `offered_at`, `expires_at`, `responded_at`, `eta_s`, `eta_source` (`road`, `estimate`), `distance_m`, `cost`, `cost_parts` jsonb, `candidates` jsonb (at most 10: courier id, eta, cost; for later learning).
- Unique partial index on `courier_id` where `status='pending'`; the same on `order_id`. Indexes for (order_id), (courier_id, offered_at desc), pending by `expires_at`.

`dispatch_eta_factor` (tier, factor, samples, updated_at) and `dispatch_values` (cell, hour bucket, value, samples, updated_at).

Offers and candidates older than 90 days are purged by the sweeper.

## Who can get an offer (hard rules)

Approved identity check; online; last position at most 120 s old; active vehicle equal to the order's; not the sender; no active order; no pending offer; never offered this order before; not cooling down; pickup inside the courier's own radius around their preferred origin or position; pickup ETA at most: on_foot 20 min, two_wheel 20, hand_cart 25, four_wheel 30.

Cooling down: after 3 offers in a row without an answer, no direct offers for 10 minutes. The open list still works for them. A refusal is an answer and is never punished by a pause.

## Cost of a pair, in seconds

`eta + staleness + answer risk - idle credit - way home - value`
- `eta`: road time to the pickup times the correction factor. For a finishing courier: time left to their drop-off + 120 s + time from there.
- `staleness`: half a second for each second of position age above 30.
- `answer risk`: up to 120 s, from the share of unanswered offers in the last 20, smoothed with 2 answered and 1 unanswered. Refusals do not count.
- `idle credit`: up to 20 s, rising over 45 minutes since the last delivery or since coming online. It only decides between couriers who are about equally near (was 90 s; see the simulator's first run).
- `way home`: 120 s when the drop-off is within 2 km of the courier's preferred destination.
- `value`: `value_weight` times the value difference, limited to 60 s either way. Zero until the cell has 30 samples.

Match as many orders as possible first, then the lowest total cost. Equal cost: the older order, then the smaller id, so the same input always gives the same result.

## The tick

Every 2 s, and at once after a new order, a refusal or a release. It runs in the API process. Two processes at once must be harmless, because the database decides.
1. Pending offers past `expires_at` + 2 s become `expired`.
2. Take `placed` orders in phase `searching` without a pending offer and with `next_attempt_at` due. A new order gets its `order_dispatch` row in the same transaction as the order; orders placed earlier than the switch to `on` count as `open`.
3. Find couriers in rings until 8 are found or the last ring is reached. Also couriers in `in_transit` who finish within 6 minutes.
4. ETA: estimate for all (straight line x 1.3; km/h: on_foot 4.5, two_wheel 12, hand_cart 3.8, four_wheel 3.5), then a road matrix for the best 5 per order.
5. Match. Available courier: create the offer. Finishing courier: hold the order, `next_attempt_at` in 5 s, at most `hold_seconds` in total per order, and only if they beat the best available courier by 60 s or more; otherwise offer to the available one now. **Off by default** (`hold_seconds` 0): the first run showed that 60 s cannot work, because the handover alone takes about 120 s. The code stays; look at it again with real trip times.
6. Nobody fits, `max_rounds` used, or `search_seconds` over: phase `open`. Then it works as today: visible in the radar to every suitable courier.

Creating an offer is one transaction: courier lock (the existing `accept:` advisory lock), then the order row `FOR UPDATE`, check again that the order is `placed` and the courier is free, insert. A unique violation means someone was faster: skip, retry on the next tick. Always lock in this order: courier, then order.

Road matrix: Valhalla `sources_to_targets` (pedestrian for on_foot, hand_cart and four_wheel; bicycle for two_wheel) through the existing `upstream` limiter. A failed or refused matrix call pauses only the matrix, never the routes that price quotes use. Customers' price quotes come first: at most one matrix call every 5 s, 1.5 s timeout, cache 10 minutes on ~100 m cells, and on any failure the estimate. Send coordinates only, nothing that identifies a person.

## API

Courier, all answers without the recipient's phone:
- `GET /api/courier/offer` -> `{offer: null, mode}` or `{mode, offer: {id, order: <same shape as a radar order>, etaSec, etaSource, distanceM, onMyWay, offeredAt, expiresAt, remainingMs, totalMs}}`
- `POST /api/courier/offers/{id}/accept` -> `200 {status:"matched", orderId}`. Repeating it answers the same 200. `409` with `code`: `offer_expired`, `offer_cancelled`, `courier_busy`, `tier_mismatch`. Someone else's offer: 404.
- `POST /api/courier/offers/{id}/decline` -> `200 {status:"declined"}`, also when repeated or already expired.

Changes to what exists, only in mode `on`:
- Radar list: only orders in phase `open` (or without a dispatch row). A courier with a pending offer sees that order through the offer only.
- `POST /api/orders/{id}/accept`: an order in phase `searching` answers `409 {code:"offered_to_other"}`, unless the pending offer is this courier's, which then counts as accepting the offer.
- Customer order: `dispatch: {phase, offered: bool}` while the order is `placed`. Never who was asked or how many refused.
- Sender cancels, admin cancels, order expires, courier goes offline or is blocked, or changes vehicle: the pending offer becomes `cancelled` in the same transaction.
- Courier cancels in status `matched`, before pickup: the order goes back to `placed` instead of being cancelled. `courier_id` and `matched_at` are cleared, the offer becomes `released` (a row is added if there was none), that courier is not asked again, the search starts anew with a new `search_started_at`, and expiry counts from it. A paid order stays paid. An unpaid gateway payment in flight is handled exactly as on cancel; one in an unknown state is left alone and the order stays payable. The sender is told "سفیر انصراف داد. دنبال سفیر دیگری می‌گردیم." After pickup, cancelling works as today.

Push for an offer: title "یک بار برای شما", body with fare, distance to the pickup and vehicle, no names or addresses, URL `/courier`, tag `offer-<id>`, time to live equal to the offer.

`GET /api/admin/dispatch/metrics?hours=24` (admin only, JSON, no page): offers by status, median and p90 answer time, median and p90 ETA promised and actual, orders opened and why, orders without a courier, share of old positions, conflicts, tick time. The admin panel itself does not change.

## Learning, from our own data only

- Correction factor per vehicle: median of real (accept to pickup) over predicted, from the last 200 trips, limited to 0.7 to 2.0, used from 30 samples. Recomputed once a night.
- Value table: temporal difference over cells of about 1 km and 4-hour buckets, from delivered trips and idle time (idle counts as zero reward), recomputed once a night. Used only if `value_weight` is above 0.

## Go package `internal/dispatch` (no database, no HTTP)

```go
type Point struct{ Lat, Lng float64 }
type Order struct {
	ID, Tier         string
	Pickup, Dropoff  Point
	WaitS            float64 // since the search started
	CreatedAt        time.Time
}
type Courier struct {
	ID, Tier                   string
	At                         Point
	FixAgeS, IdleS             float64
	Finishing                  bool    // on a trip, free soon
	FreeInS                    float64 // Finishing: time until free, handover included
	FreeAt                     Point   // Finishing: where
	Offers, Unanswered         int     // last 20 offers
	PrefDest                   *Point
}
type Leg struct { Seconds float64; Meters int; Source string } // "road" or "estimate"
type CostParts struct { ETA, Staleness, Risk, Idle, WayHome, Value float64 }
type Pair struct { OrderID, CourierID string; Leg Leg; ETAS, Cost float64; Parts CostParts }

// Eligible reports whether the order may go to the courier at all (the SQL filter
// already applied the account rules; excluded holds pairs already offered).
type Input struct {
	Orders   []Order
	Couriers []Courier
	Allowed  func(orderID, courierID string) bool
	Leg      func(o Order, c Courier) Leg
	Value    func(p Point, at time.Time) float64 // nil: no value signal
	Now      time.Time
	Held     map[string]float64 // seconds each order was already held
}
type Result struct {
	Offers    []Pair
	Holds     []Pair
	Unmatched []string
	Ranked    map[string][]Pair // best 10 per order, for the log
}
func Plan(in Input, cfg Config) Result
func Estimate(tier string, from, to Point) Leg
```

## Simulator `cmd/dispatchsim`

Discrete events, seeded, no network or database. Order arrivals by time of day, couriers of the four kinds coming and going, movement between trips, refusal, silence, sender giving up, pickup and delivery times, late trips, old positions. Policies: `first-tap` (today), `nearest` (one by one), `batch` (this design). Scenarios: quiet, normal, rush, few couriers, two uneven districts, many silent couriers. At least 20 seeds each. Prints median and p90 time from order to pickup, orders without a courier, courier busy share, spread of earnings between couriers, and conflicts (must be 0).

It passes if `batch` is not worse than `nearest` on median and p90 pickup time and unmatched orders in any scenario, and better in rush and in uneven districts. If it does not pass, report the numbers as they are. Do not tune the scenarios to make it win.

**First run (seeds 1-20, 2026-12-24): failed** in 5 of 6 scenarios. `batch` and `nearest` differ by about noise; both reach the pickup 0.4 to 2.9 minutes sooner (median) than `first-tap`, with the assumption that couriers look at the open list every 45 s and answer an offer in 4 to 24 s. Orders without a courier did not change, nor did the spread of earnings.

**Second run, terms fixed before it runs:** the two changes above (no holding, idle credit 20 s), nothing else; new seeds 21-60; same scenarios. Print the rule above unchanged, and next to it the paired difference per seed with its standard error: `batch` counts as worse or better than `nearest` only beyond two standard errors. Also `first-tap` with couriers looking every 10, 20 and 45 s, to show how much of the gain depends on that assumption. Whatever comes out is the result; no third set of settings.

**Second run, results** (seeds 21-60, `go run ./cmd/dispatchsim -from 21 -seeds 40`). Times are minutes from order to pickup.

| scenario | policy | median | p90 | no courier % | busy % | earnings spread | conflicts |
|---|---|---|---|---|---|---|---|
| quiet | first-tap-10s | 15.86 | 29.24 | 34.90 | 6.3 | 1.182 | 0 |
| quiet | first-tap-20s | 15.79 | 28.94 | 35.41 | 6.2 | 1.203 | 0 |
| quiet | first-tap-45s | 16.30 | 29.14 | 35.32 | 6.2 | 1.216 | 0 |
| quiet | nearest | 13.53 | 28.45 | 35.38 | 5.9 | 1.192 | 0 |
| quiet | batch | 13.52 | 28.44 | 35.32 | 5.9 | 1.195 | 0 |
| normal | first-tap-10s | 15.94 | 29.44 | 32.88 | 23.4 | 0.660 | 0 |
| normal | first-tap-20s | 16.07 | 29.42 | 32.95 | 23.4 | 0.650 | 0 |
| normal | first-tap-45s | 16.28 | 30.25 | 33.36 | 23.3 | 0.658 | 0 |
| normal | nearest | 13.69 | 28.75 | 32.87 | 22.2 | 0.666 | 0 |
| normal | batch | 13.80 | 28.73 | 32.78 | 22.3 | 0.663 | 0 |
| rush | first-tap-10s | 16.38 | 29.93 | 36.03 | 41.9 | 0.527 | 0 |
| rush | first-tap-20s | 16.52 | 30.11 | 36.17 | 41.8 | 0.525 | 0 |
| rush | first-tap-45s | 16.70 | 30.31 | 36.81 | 41.3 | 0.525 | 0 |
| rush | nearest | 14.84 | 29.54 | 36.54 | 39.8 | 0.528 | 0 |
| rush | batch | 14.79 | 29.46 | 36.50 | 39.9 | 0.529 | 0 |
| few-couriers | first-tap-10s | 16.73 | 30.34 | 64.52 | 26.7 | 0.777 | 0 |
| few-couriers | first-tap-20s | 17.08 | 31.47 | 64.78 | 26.7 | 0.781 | 0 |
| few-couriers | first-tap-45s | 17.09 | 31.35 | 64.98 | 26.4 | 0.765 | 0 |
| few-couriers | nearest | 16.43 | 31.00 | 64.70 | 26.2 | 0.771 | 0 |
| few-couriers | batch | 16.35 | 31.00 | 64.66 | 26.2 | 0.773 | 0 |
| uneven-districts | first-tap-10s | 13.92 | 27.87 | 27.16 | 24.4 | 0.919 | 0 |
| uneven-districts | first-tap-20s | 14.05 | 28.13 | 27.14 | 24.4 | 0.916 | 0 |
| uneven-districts | first-tap-45s | 14.24 | 28.21 | 27.63 | 24.2 | 0.922 | 0 |
| uneven-districts | nearest | 11.39 | 26.97 | 27.75 | 22.7 | 0.987 | 0 |
| uneven-districts | batch | 11.39 | 26.98 | 27.84 | 22.7 | 0.989 | 0 |
| silent-couriers | first-tap-10s | 16.78 | 30.65 | 37.07 | 21.6 | 0.825 | 0 |
| silent-couriers | first-tap-20s | 16.85 | 30.76 | 37.57 | 21.5 | 0.813 | 0 |
| silent-couriers | first-tap-45s | 17.14 | 31.14 | 37.61 | 21.5 | 0.801 | 0 |
| silent-couriers | nearest | 15.96 | 30.44 | 37.35 | 21.1 | 0.783 | 0 |
| silent-couriers | batch | 15.88 | 30.43 | 37.31 | 21.1 | 0.796 | 0 |

`batch` minus `nearest`, mean of per-seed differences ± standard error. "Original rule" is the rule above on the pooled numbers.

| scenario | median min | p90 min | no courier % | beyond 2 standard errors | original rule |
|---|---|---|---|---|---|
| quiet | -0.03±0.05 | -0.06±0.15 | -0.06±0.07 | no difference | pass (not worse) |
| normal | +0.12±0.06 | -0.02±0.07 | -0.09±0.06 | no difference | fail (not worse) |
| rush | -0.05±0.05 | -0.04±0.08 | -0.03±0.06 | no difference | pass (better) |
| few-couriers | -0.07±0.03 | +0.02±0.10 | -0.03±0.06 | median better | pass (not worse) |
| uneven-districts | +0.02±0.05 | -0.08±0.11 | +0.10±0.09 | no difference | fail (better) |
| silent-couriers | -0.09±0.06 | -0.04±0.07 | -0.03±0.08 | no difference | pass (not worse) |

The original rule does not hold: it fails in normal and uneven-districts. No difference beyond two standard errors goes against `batch`. The simulator opens an order whose couriers all went to other orders; the server keeps it searching, so that case is not measured here.

What matching is for, whatever the numbers say: two orders never wait for the same courier, and the result does not depend on the order in which requests arrive.

## Courier screen

Mockups `v2/screens/25-incoming.png` and `26-incoming-last.png`. Full screen over any courier page except registration, identity check and an active order.
- Sky on top, vehicle of the order on its lower edge, ring at the upper left, fare 44, three tags, route, payment line, main button "قبول سفارش", quiet button "رد کردن".
- Lead text: "حدود N دقیقه تا مبدأ" (minutes rounded up, at least 1); with `onMyWay` add "، هم‌مسیر مقصد شما".
- Ring: the open ring of the logo; its gap grows as time runs out. Time comes from `remainingMs` at the moment of the answer, never from the phone's clock against `expiresAt`. In the last 5 seconds the number beats once per second (scale 1.12, 140 ms). Announce to screen readers at the start and at 10 seconds only.
- Entrance: the sky wipes in as a circle from the ring, 480 ms `--ease-out`; the vehicle rolls in, 520 ms; the sheet part rises, 260 ms. Leaving: 200 ms. Reduced motion: fade.
- One short vibration `[120, 60, 120]` when it appears, if the phone allows it. Sound: none.
- Accept: the ring turns in the slab, then go to `/courier/orders/{id}`. Refuse: closes at once, toast "رد شد. پیشنهاد بعدی می‌آید."
- Time over: buttons switch off, closes, toast "زمان این پیشنهاد تمام شد". Cancelled: toast "این سفارش لغو شد". An accept that came too late says what happened and never shows success.
- Focus moves into the dialog and back. The back gesture closes nothing by accident: it does not refuse.
- Ask the server every 3 s while online, the page is visible and there is no active order; at once on becoming visible, on focus and on coming online. While an offer is open, ask every 3 s too, so a cancelled order disappears. In mode `off` or `shadow` ask every 60 s.

## Sender's text while searching (screen 08)

First line by state, then the existing line about the time limit:
- searching: "مناسب‌ترین سفیر نزدیک را پیدا می‌کنیم."
- offered: "سفارش به یک سفیر نزدیک پیشنهاد شد. منتظر جواب او هستیم."
- open: "سفارش برای همهٔ سفیرهای نزدیک باز است."

## Done means

No double assignment under parallel accept, refuse, cancel, expiry and two dispatchers at once (`-race`). Mode `off` behaves exactly as before. Every offer ends in one final state. The simulator passes or its real numbers are reported. Full journey on staging with two couriers: offer, refuse, next courier, accept, courier cancels, next courier, delivered.
