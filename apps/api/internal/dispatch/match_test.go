package dispatch

import (
	"math"
	"math/rand/v2"
	"slices"
	"testing"
)

// score is the weight of one assignment, which must use each column once.
func score(t *testing.T, cost [][]float64, pick []int) (w weight) {
	n, used := len(cost), map[int]bool{}
	for i, j := range pick {
		if j < 0 {
			w = w.add(weight{1, 0, 0, 0})
			continue
		}
		if used[j] || math.IsNaN(cost[i][j]) {
			t.Fatalf("invalid matching %v for %v", pick, cost)
		}
		used[j] = true
		w = w.add(weight{0, int64(math.Round(cost[i][j] * 1000)), int64(i), int64(n-i) * int64(j)})
	}
	return w
}

// brute enumerates every partial assignment and returns the best weight.
func brute(cost [][]float64, cols int) weight {
	n := len(cost)
	bw := inf
	used := make([]bool, cols)
	var rec func(i int, w weight)
	rec = func(i int, w weight) {
		if i == n {
			if w.less(bw) {
				bw = w
			}
			return
		}
		rec(i+1, w.add(weight{1, 0, 0, 0}))
		for j := range cols {
			if used[j] || math.IsNaN(cost[i][j]) {
				continue
			}
			used[j] = true
			rec(i+1, w.add(weight{0, int64(math.Round(cost[i][j] * 1000)), int64(i), int64(n-i) * int64(j)}))
			used[j] = false
		}
	}
	rec(0, weight{})
	return bw
}

func TestMatchAgainstBruteForce(t *testing.T) {
	r := rand.New(rand.NewPCG(1, 2))
	for k := range 4000 {
		n, m := 1+r.IntN(5), r.IntN(6)
		cost := make([][]float64, n)
		for i := range cost {
			cost[i] = make([]float64, m)
			for j := range cost[i] {
				switch {
				case r.Float64() < 0.3:
					cost[i][j] = math.NaN()
				case k%2 == 0: // many ties
					cost[i][j] = float64(r.IntN(4) - 1)
				default:
					cost[i][j] = r.Float64()*2000 - 200
				}
			}
		}
		got, want := match(cost, m), brute(cost, m)
		if score(t, cost, got) != want || !slices.Equal(got, match(cost, m)) {
			t.Fatalf("case %d %v: got %v, want %v", k, cost, got, want)
		}
	}
}

func TestTwoByTwo(t *testing.T) {
	min2, min3, min10 := 120.0, 180.0, 600.0
	mins := map[[2]string]float64{{"A", "X"}: min2, {"A", "Y"}: min3, {"B", "X"}: min2, {"B", "Y"}: min10}
	in := Input{
		Now:      t0,
		Orders:   []Order{{ID: "B", Tier: "on_foot", CreatedAt: t0.Add(1)}, {ID: "A", Tier: "on_foot", CreatedAt: t0}},
		Couriers: []Courier{{ID: "Y", Tier: "on_foot"}, {ID: "X", Tier: "on_foot"}},
		Leg:      func(o Order, c Courier) Leg { return Leg{Seconds: mins[[2]string{o.ID, c.ID}]} },
	}
	res := Plan(in, DefaultConfig())
	got := map[string]string{}
	for _, p := range res.Offers {
		got[p.OrderID] = p.CourierID
	}
	if got["A"] != "Y" || got["B"] != "X" {
		t.Fatalf("got %v", got)
	}
}

func TestTiesGoToOlderThenSmallerID(t *testing.T) {
	in := Input{
		Orders: []Order{
			{ID: "a", Tier: "on_foot", CreatedAt: t0.Add(5)},
			{ID: "z", Tier: "on_foot", CreatedAt: t0},
		},
		Couriers: []Courier{{ID: "2", Tier: "on_foot"}, {ID: "1", Tier: "on_foot"}},
		Leg:      func(Order, Courier) Leg { return Leg{Seconds: 100} },
	}
	res := Plan(in, DefaultConfig())
	if len(res.Offers) != 2 || res.Offers[0].OrderID != "z" || res.Offers[0].CourierID != "1" {
		t.Fatalf("two couriers: %+v", res.Offers)
	}
	in.Couriers = in.Couriers[:1]
	res = Plan(in, DefaultConfig())
	if len(res.Offers) != 1 || res.Offers[0].OrderID != "z" || !slices.Equal(res.Unmatched, []string{"a"}) {
		t.Fatalf("one courier: %+v %v", res.Offers, res.Unmatched)
	}
}

func TestHolding(t *testing.T) {
	cfg := DefaultConfig()
	cfg.HoldSeconds = 60
	order := Order{ID: "o", Tier: "on_foot", CreatedAt: t0}
	free := Courier{ID: "free", Tier: "on_foot"}
	busy := Courier{ID: "busy", Tier: "on_foot", Finishing: true, FreeInS: 40}
	plan := func(freeLeg, busyLeg, held float64, couriers ...Courier) Result {
		return Plan(Input{
			Orders: []Order{order}, Couriers: couriers, Held: map[string]float64{"o": held},
			Leg: func(_ Order, c Courier) Leg {
				if c.Finishing {
					return Leg{Seconds: busyLeg}
				}
				return Leg{Seconds: freeLeg}
			},
		}, cfg)
	}
	// Costs are eta + 40 s risk for both, so the gap is in the eta.
	if r := plan(400, 300, 0, free, busy); len(r.Holds) != 1 || len(r.Offers) != 0 {
		t.Errorf("exactly 60 s better: %+v", r)
	}
	if r := plan(399, 300, 0, free, busy); len(r.Holds) != 0 || len(r.Offers) != 1 {
		t.Errorf("59 s better: %+v", r)
	}
	if r := plan(900, 100, 55, free, busy); len(r.Holds) != 1 {
		t.Errorf("last hold: %+v", r)
	}
	if r := plan(900, 100, 56, free, busy); len(r.Offers) != 1 {
		t.Errorf("over the hold limit: %+v", r)
	}
	if r := plan(0, 100, 0, busy); len(r.Holds) != 1 {
		t.Errorf("only a finishing courier: %+v", r)
	}
	r := plan(0, 100, 60, busy)
	if len(r.Holds) != 0 || len(r.Unmatched) != 1 || len(r.Ranked["o"]) != 1 {
		t.Errorf("hold used up: %+v", r)
	}
	cfg.HoldOnlyIfFreeInBudget = true
	if r := plan(900, 100, 30, free, busy); len(r.Offers) != 1 {
		t.Errorf("cannot be free in budget: %+v", r)
	}
}
