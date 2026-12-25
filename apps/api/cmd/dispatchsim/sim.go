package main

import (
	"container/heap"
	"fmt"
	"math"
	"strconv"
	"time"

	"github.com/barrow/api/internal/dispatch"
)

type policy struct {
	name   string
	offers bool // false: today's open list only
	batch  bool
	look   float64 // mean seconds between looks at the open list; 0 is 45
	tune   func(*dispatch.Config)
}

type event struct {
	at  float64
	seq int
	do  func()
}

type queue []event

func (q queue) Len() int { return len(q) }
func (q queue) Less(i, j int) bool {
	return q[i].at < q[j].at || (q[i].at == q[j].at && q[i].seq < q[j].seq)
}
func (q queue) Swap(i, j int) { q[i], q[j] = q[j], q[i] }
func (q *queue) Push(x any)   { *q = append(*q, x.(event)) }
func (q *queue) Pop() any     { old := *q; e := old[len(old)-1]; *q = old[:len(old)-1]; return e }
func (s *sim) after(d float64, f func()) {
	s.seq++
	heap.Push(&s.queue, event{s.now + d, s.seq, f})
}

type offer struct {
	order, courier int
	done           bool
}

type order struct {
	orderSpec
	id                    string
	open, gone            bool // gone: the sender gave up
	courier               int  // -1 until taken
	pickedAt, deliveredAt float64
	rounds                int
	held, next            float64
	asked                 map[int]bool
	pending               *offer
}

type trip struct {
	from, to   xy
	start, end float64
}

type courier struct {
	courierSpec
	id           string
	at           xy
	order        int // -1 when free
	toDrop       bool
	leg          trip
	pending      *offer
	history      []bool // true: the offer went unanswered
	streak       int
	coolUntil    float64
	lastDone     float64
	busy, earned float64
}

type sim struct {
	cfg    dispatch.Config
	pol    policy
	seed   uint64
	now    float64
	seq    int
	queue  queue
	orders []*order
	cs     []*courier
	open   []int // orders in the open list, oldest first
	res    result
}

var epoch = time.Date(2026, 3, 1, 4, 30, 0, 0, time.UTC) // 08:00 in Tehran

func (s *sim) online(c *courier) (since float64, ok bool) {
	for _, p := range c.sessions {
		if s.now >= p[0] && s.now < p[1] {
			return p[0], true
		}
	}
	return 0, false
}

func (s *sim) free(c *courier) bool {
	_, on := s.online(c)
	return on && c.order < 0 && c.pending == nil
}

func (c *courier) position(now float64) xy {
	if c.order < 0 {
		return c.at
	}
	f := 1.0
	if c.leg.end > c.leg.start {
		f = math.Max(0, math.Min(1, (now-c.leg.start)/(c.leg.end-c.leg.start)))
	}
	return xy{c.leg.from.x + f*(c.leg.to.x-c.leg.from.x), c.leg.from.y + f*(c.leg.to.y-c.leg.from.y)}
}

func travel(tier string, a, b xy) float64 {
	return dispatch.Estimate(tier, a.point(), b.point()).Seconds
}

// realTravel is what the trip takes: the courier's pace, noise, and some trips
// that run very late.
func (s *sim) realTravel(ci, oi, part int, a, b xy) float64 {
	c := s.cs[ci]
	t := travel(c.tier, a, b) * c.speed * math.Exp(0.15*gauss(s.seed, rollTravel, ci, oi, part))
	if u := roll(s.seed, rollLate, ci, oi, part); u < 0.06 {
		t *= 1.5 + u/0.06
	}
	return t
}

// refuses: the farther the pickup, the more likely a courier says no.
func (s *sim) refuses(ci, oi int) bool {
	c, o := s.cs[ci], s.orders[oi]
	x := travel(c.tier, c.at, o.from) / s.cfg.MaxETAS[c.tier]
	return roll(s.seed, rollRefuse, ci, oi) < math.Min(1, 0.08+0.6*x*x)
}

func (s *sim) assign(oi, ci int) {
	o, c := s.orders[oi], s.cs[ci]
	if o.courier >= 0 || o.gone || c.order >= 0 {
		s.res.conflicts++
		return
	}
	o.courier, c.order, c.toDrop = ci, oi, false
	s.closeOpen(oi)
	from := c.at
	d := s.realTravel(ci, oi, 0, from, o.from)
	c.leg = trip{from, o.from, s.now, s.now + d}
	handover := 60 + 120*roll(s.seed, rollHandover, oi)
	started := s.now
	s.after(d+handover, func() {
		o.pickedAt = s.now
		d2 := s.realTravel(ci, oi, 1, o.from, o.to)
		c.toDrop, c.leg = true, trip{o.from, o.to, s.now, s.now + d2}
		s.after(d2+120, func() {
			o.deliveredAt = s.now
			c.order, c.at, c.lastDone = -1, o.to, s.now
			c.busy += s.now - started
			c.earned += 30000 + 20*dist(o.from, o.to)
		})
	})
}

func (s *sim) closeOpen(oi int) {
	for i, x := range s.open {
		if x == oi {
			s.open = append(s.open[:i], s.open[i+1:]...)
			return
		}
	}
}

func (s *sim) openUp(o *order, oi int, why string) {
	if !o.open {
		o.open = true
		s.open = append(s.open, oi)
		s.res.opened[why]++
	}
}

// look is a courier reading the open list and tapping the nearest order they
// are willing to take.
func (s *sim) look(ci, n int) {
	c := s.cs[ci]
	if s.free(c) {
		best, bd := -1, math.Inf(1)
		for _, oi := range s.open {
			o := s.orders[oi]
			d := dist(c.at, o.from)
			if o.tier == c.tier && d <= c.radius && d < bd && !s.refuses(ci, oi) {
				best, bd = oi, d
			}
		}
		if best >= 0 {
			s.assign(best, ci)
		}
	}
	mean := 45.0
	if s.pol.look > 0 {
		mean = s.pol.look
	}
	if c.silent {
		mean = 600
	}
	s.after(-mean*math.Log(1-roll(s.seed, rollLook, ci, n)), func() { s.look(ci, n+1) })
}

// drift moves an idle courier a little, towards home in the two districts.
func (s *sim) drift(sc scenario, ci, n int) {
	c := s.cs[ci]
	if c.order < 0 {
		to := xy{c.at.x + 120*gauss(s.seed, rollDrift, ci, n, 0), c.at.y + 120*gauss(s.seed, rollDrift, ci, n, 1)}
		if sc.twoDistricts {
			h := districts[c.district]
			if d := dist(c.at, h); d > 600 {
				step := math.Min(300, d) / d
				to = xy{to.x + (h.x-c.at.x)*step, to.y + (h.y-c.at.y)*step}
			}
		}
		c.at = inCity(to)
	}
	s.after(300, func() { s.drift(sc, ci, n+1) })
}

// endOffer records how an offer ended and returns the order to the search.
func (s *sim) endOffer(of *offer, unanswered bool) {
	of.done = true
	o, c := s.orders[of.order], s.cs[of.courier]
	o.pending, c.pending = nil, nil
	c.history = append(c.history, unanswered)
	if len(c.history) > 20 {
		c.history = c.history[1:]
	}
	if !unanswered {
		c.streak = 0
	} else if c.streak++; c.streak >= 3 {
		c.streak, c.coolUntil = 0, s.now+600
	}
}

func (s *sim) offer(oi, ci int) {
	o, c := s.orders[oi], s.cs[ci]
	if o.pending != nil || c.pending != nil || c.order >= 0 || o.courier >= 0 || o.asked[ci] {
		s.res.conflicts++
		return
	}
	of := &offer{order: oi, courier: ci}
	o.pending, c.pending, o.asked[ci] = of, of, true
	o.rounds++
	s.res.offers++
	ignore := 0.08
	if c.silent {
		ignore = 0.85
	}
	if roll(s.seed, rollSilent, ci, oi) < ignore {
		s.after(float64(s.cfg.OfferSeconds)+2, func() {
			if !of.done {
				s.res.unanswered++
				s.endOffer(of, true)
				s.tick()
			}
		})
		return
	}
	s.after(4+20*roll(s.seed, rollDelay, ci, oi), func() {
		if of.done {
			return
		}
		no := s.refuses(ci, oi)
		s.endOffer(of, false)
		if no {
			s.res.refused++
			s.tick()
		} else {
			s.assign(oi, ci)
		}
	})
}

// tick is the design's tick: take the due orders, find couriers, match.
func (s *sim) tick() {
	if !s.pol.offers {
		return
	}
	var due []int
	for oi, o := range s.orders {
		if o.open || o.gone || o.courier >= 0 || o.pending != nil || o.next > s.now {
			continue
		}
		switch {
		case o.rounds >= s.cfg.MaxRounds:
			s.openUp(o, oi, "rounds")
		case s.now-o.at >= float64(s.cfg.SearchSeconds):
			s.openUp(o, oi, "time")
		default:
			due = append(due, oi)
		}
	}
	if len(due) == 0 {
		return
	}
	s.match(due)
}

func (s *sim) input(due []int) (dispatch.Input, map[string]int) {
	in := dispatch.Input{Now: epoch.Add(time.Duration(s.now * float64(time.Second))), Held: map[string]float64{}}
	index := map[string]int{}
	var ids []int
	for i, c := range s.cs {
		since, on := s.online(c)
		if !on || c.pending != nil || s.now < c.coolUntil {
			continue
		}
		age := 20 * roll(s.seed, rollAge, i, int(s.now/30))
		if c.flaky {
			age = 180 * roll(s.seed, rollFlaky, i, int(s.now/30))
		}
		d := dispatch.Courier{ID: c.id, Tier: c.tier, At: c.position(s.now - age).point(), FixAgeS: age}
		for _, u := range c.history {
			d.Offers++
			if u {
				d.Unanswered++
			}
		}
		if c.prefDest != nil {
			p := c.prefDest.point()
			d.PrefDest = &p
		}
		switch {
		case c.order < 0:
			d.IdleS = s.now - math.Max(since, c.lastDone)
		case s.pol.batch && c.toDrop:
			to := s.orders[c.order].to
			d.Finishing, d.FreeAt = true, to.point()
			d.FreeInS = travel(c.tier, c.position(s.now), to) + 120
			if d.FreeInS > 360 {
				continue
			}
		default:
			continue
		}
		in.Couriers = append(in.Couriers, d)
		ids = append(ids, i)
		index[c.id] = i
	}
	allowed := map[string]map[string]bool{}
	for _, oi := range due {
		o := s.orders[oi]
		in.Orders = append(in.Orders, dispatch.Order{
			ID: o.id, Tier: o.tier, Pickup: o.from.point(), Dropoff: o.to.point(),
			WaitS: s.now - o.at, CreatedAt: epoch.Add(time.Duration(o.at * float64(time.Second))),
		})
		in.Held[o.id] = o.held
		// Rings: widen until 8 free couriers are inside.
		ring := 0.0
		where := func(i int) xy {
			if c := s.cs[i]; c.order >= 0 {
				return s.orders[c.order].to
			}
			return s.cs[i].at
		}
		for _, ring = range []float64{1500, 3000, 6000, 12000} {
			n := 0
			for _, i := range ids {
				if s.cs[i].tier == o.tier && s.cs[i].order < 0 && dist(where(i), o.from) <= ring {
					n++
				}
			}
			if n >= 8 {
				break
			}
		}
		set := map[string]bool{}
		for _, i := range ids {
			d := dist(where(i), o.from)
			if !o.asked[i] && d <= ring && d <= s.cs[i].radius {
				set[s.cs[i].id] = true
			}
		}
		allowed[o.id] = set
	}
	in.Allowed = func(o, c string) bool { return allowed[o][c] }
	return in, index
}

func (s *sim) match(due []int) {
	in, index := s.input(due)
	var res dispatch.Result
	if s.pol.batch {
		res = dispatch.Plan(in, s.cfg)
	} else {
		res = nearest(in, s.cfg)
	}
	orderAt := func(id string) int { n, _ := strconv.Atoi(id[1:]); return n }
	for _, p := range res.Holds {
		o := s.orders[orderAt(p.OrderID)]
		o.held += s.cfg.HoldStepS
		o.next = s.now + s.cfg.HoldStepS
		s.res.holds++
		s.after(s.cfg.HoldStepS, s.tick)
	}
	for _, p := range res.Offers {
		s.offer(orderAt(p.OrderID), index[p.CourierID])
	}
	for _, id := range res.Unmatched {
		why := "nobody fits"
		if len(res.Ranked[id]) > 0 {
			why = "taken"
		}
		s.openUp(s.orders[orderAt(id)], orderAt(id), why)
	}
}

// nearest offers one order at a time, oldest first, to the courier with the
// shortest way to the pickup.
func nearest(in dispatch.Input, cfg dispatch.Config) dispatch.Result {
	cfg.StalePerS, cfg.RiskMaxS, cfg.IdleMaxS, cfg.WayHomeS = 0, 0, 0, 0
	var out dispatch.Result
	used := map[string]bool{}
	allowed := in.Allowed
	orders := in.Orders
	in.Allowed = func(o, c string) bool { return !used[c] && allowed(o, c) }
	for _, o := range orders {
		in.Orders = []dispatch.Order{o}
		r := dispatch.Plan(in, cfg)
		for _, p := range r.Offers {
			used[p.CourierID] = true
			out.Offers = append(out.Offers, p)
		}
		out.Unmatched = append(out.Unmatched, r.Unmatched...)
	}
	return out
}

func run(sc scenario, pol policy, seed uint64) result { return runChecked(sc, pol, seed, nil) }

// runChecked calls check after every event, for the tests.
func runChecked(sc scenario, pol policy, seed uint64, check func(*sim)) result {
	w := build(sc, seed)
	s := &sim{cfg: dispatch.DefaultConfig(), pol: pol, seed: seed, res: result{opened: map[string]int{}}}
	if pol.tune != nil {
		pol.tune(&s.cfg)
	}
	for i, spec := range w.orders {
		o := &order{orderSpec: spec, id: fmt.Sprintf("o%d", i), courier: -1, asked: map[int]bool{}}
		s.orders = append(s.orders, o)
		s.after(spec.at, func() {
			if !pol.offers {
				s.openUp(o, i, "no offers")
			}
			s.tick()
			s.after(o.patience, func() {
				if o.courier < 0 {
					o.gone = true
					s.closeOpen(i)
					if of := o.pending; of != nil {
						of.done, o.pending, s.cs[of.courier].pending = true, nil, nil
					}
				}
			})
		})
	}
	// Orders that are not yet placed must not be seen by a tick.
	for _, o := range s.orders {
		o.next = o.at
	}
	for i, spec := range w.couriers {
		c := &courier{courierSpec: spec, id: fmt.Sprintf("c%03d", i), at: spec.start, order: -1}
		s.cs = append(s.cs, c)
		s.after(30*roll(seed, rollLook, i), func() { s.look(i, 1) })
		s.after(300*roll(seed, rollDrift, i), func() { s.drift(sc, i, 1) })
	}
	var beat func()
	beat = func() { s.tick(); s.after(2, beat) }
	s.after(0, beat)
	end := float64((dayHours + drainHours) * 3600)
	for len(s.queue) > 0 && s.queue[0].at <= end {
		e := heap.Pop(&s.queue).(event)
		s.now = e.at
		e.do()
		if check != nil {
			check(s)
		}
	}
	s.collect()
	return s.res
}
