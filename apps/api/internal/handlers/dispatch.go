package handlers

// The dispatcher loop: it offers searching orders to one courier at a time.

import (
	"context"
	"encoding/json"
	"log"
	"math"
	"slices"
	"sort"
	"sync"
	"time"

	"github.com/barrow/api/internal/db"
	"github.com/barrow/api/internal/dispatch"
)

const (
	dispatchInterval = 2 * time.Second
	dispatchTimeout  = 10 * time.Second
	dispatchBatch    = 50
	// Couriers are looked for ring by ring until enough are found.
	enoughCouriers = 8
	finishWithinS  = 6 * 60
	handoverS      = 120
	roadCandidates = 5
	factorSamples  = 30
)

var rings = []float64{1500, 3000, 6000, 12000}

var dispatchKick = make(chan struct{}, 1)

// KickDispatch runs the dispatcher now instead of at the next interval. It never blocks.
func KickDispatch() {
	select {
	case dispatchKick <- struct{}{}:
	default:
	}
}

// RunDispatcher ticks until ctx ends. A tick that fails or panics is logged;
// the next one starts afresh.
func RunDispatcher(ctx context.Context) {
	tick := time.NewTicker(dispatchInterval)
	defer tick.Stop()
	for ctx.Err() == nil {
		runDispatchTick(ctx)
		select {
		case <-ctx.Done():
		case <-tick.C:
		case <-dispatchKick:
		}
	}
}

func runDispatchTick(ctx context.Context) {
	start := time.Now()
	ctx, cancel := context.WithTimeout(ctx, dispatchTimeout)
	defer cancel()
	failed := true
	defer func() {
		if p := recover(); p != nil {
			log.Printf("dispatch tick: %v", p)
		}
		dispatchStats.tick(time.Since(start), failed)
	}()
	if err := dispatchTick(ctx); err != nil {
		if ctx.Err() != context.Canceled {
			log.Printf("dispatch tick: %v", err)
		}
		return
	}
	failed = false
}

func dispatchTick(ctx context.Context) error {
	pool := dbPool()
	s, err := db.ReadDispatchState(ctx, pool)
	if err != nil {
		return err
	}
	if s.Stale {
		if err := db.CloseStaleSearches(ctx, pool); err != nil {
			return err
		}
	}
	if s.Expired {
		if err := db.ExpireOffers(ctx, pool); err != nil {
			return err
		}
	}
	if s.Mode == db.DispatchOff || !(s.Due || s.Expired) {
		return nil
	}
	due, err := db.DueOrders(ctx, pool, dispatchBatch)
	if err != nil {
		return err
	}
	cfg := dispatch.DefaultConfig()
	cfg.OfferSeconds, cfg.MaxRounds, cfg.SearchSeconds = s.OfferSeconds, s.MaxRounds, s.SearchSeconds
	cfg.HoldSeconds, cfg.ValueWeight = float64(s.HoldSeconds), s.ValueWeight

	var work []db.DueOrder
	for _, o := range due {
		if o.Shadow != (s.Mode == db.DispatchShadow) {
			continue
		}
		switch {
		case o.Status != "placed":
			err = db.RetireSearch(ctx, pool, o.ID)
		case o.WaitS >= float64(s.SearchSeconds):
			err = db.OpenOrder(ctx, pool, o.ID, "timeout")
		case o.Rounds >= s.MaxRounds:
			err = db.OpenOrder(ctx, pool, o.ID, "max_rounds")
		default:
			work = append(work, o)
			continue
		}
		if err != nil {
			return err
		}
	}
	if len(work) == 0 {
		return nil
	}
	if cfg.ETAFactor, err = db.ETAFactors(ctx, pool, factorSamples); err != nil {
		return err
	}
	in := dispatch.Input{Now: time.Now(), Held: map[string]float64{}}
	if in.Value, err = valueSignal(ctx, s.ValueWeight); err != nil {
		return err
	}
	couriers := map[string]dispatch.Courier{}
	allowed := map[[2]string]bool{}
	for _, w := range work {
		found, err := nearby(ctx, w, cfg.ETAFactor)
		if err != nil {
			return err
		}
		order := dispatch.Order{ID: w.ID, Tier: w.Tier,
			Pickup:  dispatch.Point{Lat: w.PickupLat, Lng: w.PickupLng},
			Dropoff: dispatch.Point{Lat: w.DropLat, Lng: w.DropLng},
			WaitS:   w.WaitS, CreatedAt: w.CreatedAt}
		in.Orders = append(in.Orders, order)
		in.Held[w.ID] = float64(w.HeldS)
		for _, c := range found {
			couriers[c.ID] = toCourier(c, w.Tier, cfg.ETAFactor)
			allowed[[2]string{w.ID, c.ID}] = true
		}
	}
	for _, c := range couriers {
		in.Couriers = append(in.Couriers, c)
	}
	sort.Slice(in.Couriers, func(i, j int) bool { return in.Couriers[i].ID < in.Couriers[j].ID })
	in.Allowed = func(o, c string) bool { return allowed[[2]string{o, c}] }
	legs := travelLegs(ctx, in.Orders, in.Couriers, allowed)
	in.Leg = func(o dispatch.Order, c dispatch.Courier) dispatch.Leg {
		if l, ok := legs[[2]string{o.ID, c.ID}]; ok {
			return l
		}
		return dispatch.Estimate(c.Tier, setOff(c), o.Pickup)
	}
	// Someone who could still take an order: a free courier who went to another
	// one, or one about to finish while there is waiting time left.
	waitFor := func(id string, ranked []dispatch.Pair) bool {
		return slices.ContainsFunc(ranked, func(p dispatch.Pair) bool {
			return !couriers[p.CourierID].Finishing || in.Held[id]+cfg.HoldStepS <= cfg.HoldSeconds
		})
	}
	return applyPlan(ctx, s, dispatch.Plan(in, cfg), waitFor)
}

// setOff is where the courier sets off for the pickup from.
func setOff(c dispatch.Courier) dispatch.Point {
	if c.Finishing {
		return c.FreeAt
	}
	return c.At
}

func factor(factors map[string]float64, tier string) float64 {
	if f := factors[tier]; f > 0 {
		return f
	}
	return 1
}

// timeLeftS is how long an in_transit courier needs to reach the drop-off.
func timeLeftS(c db.Candidate, tier string, factors map[string]float64) float64 {
	return dispatch.Estimate(tier, dispatch.Point{Lat: c.Lat, Lng: c.Lng}, dispatch.Point{Lat: *c.TripLat, Lng: *c.TripLng}).Seconds *
		factor(factors, tier)
}

// nearby looks ring by ring until enough free couriers are found, and keeps
// them and every courier about to finish. A small ring is a cheap query.
func nearby(ctx context.Context, o db.DueOrder, factors map[string]float64) ([]db.Candidate, error) {
	var out []db.Candidate
	for _, radius := range rings {
		found, err := db.Candidates(ctx, dbPool(), o, radius)
		if err != nil {
			return nil, err
		}
		out = out[:0]
		free := 0
		for _, c := range found {
			if c.TripLat == nil || c.TripLng == nil {
				free++
			} else if timeLeftS(c, o.Tier, factors) > finishWithinS {
				continue
			}
			out = append(out, c)
		}
		if free >= enoughCouriers {
			break
		}
	}
	return out, nil
}

func toCourier(c db.Candidate, tier string, factors map[string]float64) dispatch.Courier {
	out := dispatch.Courier{ID: c.ID, Tier: tier, At: dispatch.Point{Lat: c.Lat, Lng: c.Lng},
		FixAgeS: c.FixAgeS, IdleS: c.IdleS, Offers: c.Offers, Unanswered: c.Unanswered}
	if c.PrefLat != nil && c.PrefLng != nil {
		out.PrefDest = &dispatch.Point{Lat: *c.PrefLat, Lng: *c.PrefLng}
	}
	if c.TripLat != nil && c.TripLng != nil {
		out.Finishing = true
		out.FreeAt = dispatch.Point{Lat: *c.TripLat, Lng: *c.TripLng}
		out.FreeInS = timeLeftS(c, tier, factors) + handoverS
		out.IdleS = 0
	}
	return out
}

// travelLegs estimates every allowed pair, then asks for road times for the few
// best couriers of each order. It runs outside any transaction, and a failure
// leaves the estimate.
func travelLegs(ctx context.Context, orders []dispatch.Order, couriers []dispatch.Courier, allowed map[[2]string]bool) map[[2]string]dispatch.Leg {
	legs := map[[2]string]dispatch.Leg{}
	for _, o := range orders {
		var mine []dispatch.Courier
		for _, c := range couriers {
			if c.Tier == o.Tier && allowed[[2]string{o.ID, c.ID}] {
				legs[[2]string{o.ID, c.ID}] = dispatch.Estimate(c.Tier, setOff(c), o.Pickup)
				mine = append(mine, c)
			}
		}
		if len(mine) == 0 {
			continue
		}
		slices.SortStableFunc(mine, func(a, b dispatch.Courier) int {
			total := func(c dispatch.Courier) float64 { return c.FreeInS + legs[[2]string{o.ID, c.ID}].Seconds }
			return int(math.Copysign(1, total(a)-total(b)))
		})
		mine = mine[:min(len(mine), roadCandidates)]
		from := make([]dispatch.Point, len(mine))
		for i, c := range mine {
			from[i] = setOff(c)
		}
		for i, l := range roadLegs(ctx, o.Tier, from, o.Pickup) {
			if l.Source != "" && i < len(mine) {
				legs[[2]string{o.ID, mine[i].ID}] = l
			}
		}
	}
	return legs
}

type costParts struct {
	ETA       float64 `json:"eta"`
	Staleness float64 `json:"staleness"`
	Risk      float64 `json:"risk"`
	Idle      float64 `json:"idle"`
	WayHome   float64 `json:"wayHome"`
	Value     float64 `json:"value"`
}

type loggedCandidate struct {
	CourierID string  `json:"courierId"`
	ETAS      int     `json:"etaS"`
	Cost      float64 `json:"cost"`
}

func decision(p dispatch.Pair, ranked []dispatch.Pair) db.NewOffer {
	parts, _ := json.Marshal(costParts{p.Parts.ETA, p.Parts.Staleness, p.Parts.Risk, p.Parts.Idle, p.Parts.WayHome, p.Parts.Value})
	list := []loggedCandidate{}
	for _, r := range ranked[:min(len(ranked), 10)] {
		list = append(list, loggedCandidate{r.CourierID, int(math.Round(r.ETAS)), r.Cost})
	}
	candidates, _ := json.Marshal(list)
	source := p.Leg.Source
	if source != "road" {
		source = "estimate"
	}
	return db.NewOffer{OrderID: p.OrderID, CourierID: p.CourierID, ETAS: int(math.Round(p.ETAS)), ETARawS: int(math.Round(p.Leg.Seconds)), ETASource: source,
		DistanceM: p.Leg.Meters, Cost: p.Cost, CostParts: parts, Candidates: candidates}
}

func applyPlan(ctx context.Context, s db.DispatchState, plan dispatch.Result, waitFor func(string, []dispatch.Pair) bool) error {
	pool := dbPool()
	var failed error
	// One order that fails must not stop the others.
	note := func(err error) {
		if err != nil && failed == nil {
			failed = err
		}
	}
	for _, p := range plan.Offers {
		n := decision(p, plan.Ranked[p.OrderID])
		if s.Mode == db.DispatchShadow {
			note(db.LogShadow(ctx, pool, n))
			continue
		}
		id, _, err := db.CreateOffer(ctx, pool, n)
		switch {
		case err == nil:
			pushOffer(ctx, id, p.OrderID, p.CourierID, n.DistanceM, s.OfferSeconds)
		case db.IsConflict(err):
			dispatchStats.conflict()
			note(db.RetryOrder(ctx, pool, p.OrderID, int(dispatchInterval.Seconds())))
		case err == db.ErrOfferSkipped:
			note(db.RetryOrder(ctx, pool, p.OrderID, int(dispatchInterval.Seconds())))
		default:
			note(err)
		}
	}
	step := int(dispatch.DefaultConfig().HoldStepS)
	for _, p := range plan.Holds {
		note(db.HoldOrder(ctx, pool, p.OrderID, p.CourierID, step))
	}
	for _, id := range plan.Unmatched {
		if waitFor(id, plan.Ranked[id]) {
			note(db.RetryOrder(ctx, pool, id, int(dispatchInterval.Seconds())))
		} else {
			note(db.OpenOrder(ctx, pool, id, "no_courier"))
		}
	}
	return failed
}

var vehicleNames = map[string]string{
	"on_foot": "پیاده", "two_wheel": "دوچرخه", "hand_cart": "چرخ‌دستی", "four_wheel": "گاری",
}

// pushOffer tells the courier's phone, with nothing that names a person or a place.
func pushOffer(ctx context.Context, offerID, orderID, courierID string, distanceM, seconds int) {
	o, err := db.GetOrder(ctx, dbPool(), orderID)
	if err != nil {
		log.Printf("offer push: %v", err)
		return
	}
	pushTo(notice{
		Title: "یک بار برای شما",
		Body:  "کرایه " + faThousands(db.Fare(o)) + " تومان · " + faDistance(distanceM) + " تا مبدأ · " + vehicleNames[o.Tier],
		URL:   "/courier", Tag: "offer-" + offerID, TTL: seconds,
	}, courierID)
}

func faThousands(n int) string {
	d := []rune(faDigits(n))
	out := make([]rune, 0, len(d)+4)
	for i, r := range d {
		if i > 0 && (len(d)-i)%3 == 0 {
			out = append(out, '٬')
		}
		out = append(out, r)
	}
	return string(out)
}

func faDistance(m int) string {
	if m < 1000 {
		return faDigits(max(m/10*10, 10)) + " متر"
	}
	tenths := (m + 50) / 100
	return faDigits(tenths/10) + "٫" + faDigits(tenths%10) + " کیلومتر"
}

// dispatchStats counts what only this process knows, for the metrics answer.
var dispatchStats tickStats

const tickSamples = 512

type tickStats struct {
	mu                       sync.Mutex
	ticks, failed, conflicts int
	last                     []time.Duration
	next                     int
}

func (s *tickStats) tick(d time.Duration, failed bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.ticks++
	if failed {
		s.failed++
	}
	if len(s.last) < tickSamples {
		s.last = append(s.last, d)
	} else {
		s.last[s.next] = d
		s.next = (s.next + 1) % tickSamples
	}
}

func (s *tickStats) conflict() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.conflicts++
}

func (s *tickStats) snapshot() map[string]any {
	s.mu.Lock()
	defer s.mu.Unlock()
	sorted := slices.Clone(s.last)
	slices.Sort(sorted)
	ms := func(q float64) float64 {
		if len(sorted) == 0 {
			return 0
		}
		return float64(sorted[int(q*float64(len(sorted)-1))].Microseconds()) / 1000
	}
	return map[string]any{"ticks": s.ticks, "failed": s.failed, "conflicts": s.conflicts,
		"medianMs": ms(0.5), "p90Ms": ms(0.9), "maxMs": ms(1)}
}
