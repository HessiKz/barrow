package dispatch

import (
	"math"
	"slices"
	"strings"
	"time"
)

func seconds(s float64) time.Duration { return time.Duration(s * float64(time.Second)) }

// Plan matches the orders of one tick to couriers. An offer is a free courier;
// a hold is a courier who is about to finish and is enough better to wait for.
func Plan(in Input, cfg Config) Result {
	orders := slices.Clone(in.Orders)
	slices.SortFunc(orders, func(a, b Order) int {
		if c := a.CreatedAt.Compare(b.CreatedAt); c != 0 {
			return c
		}
		return strings.Compare(a.ID, b.ID)
	})
	couriers := slices.Clone(in.Couriers)
	slices.SortFunc(couriers, func(a, b Courier) int { return strings.Compare(a.ID, b.ID) })

	res := Result{Ranked: map[string][]Pair{}}
	cost := make([][]float64, len(orders))
	pairs := make([][]Pair, len(orders))
	for i, o := range orders {
		cost[i], pairs[i] = make([]float64, len(couriers)), make([]Pair, len(couriers))
		var all []Pair
		bestFree := math.Inf(1)
		for j, c := range couriers {
			cost[i][j] = math.NaN()
			p, ok := price(in, o, c, cfg)
			if !ok {
				continue
			}
			all = append(all, p)
			pairs[i][j] = p
			if !c.Finishing {
				cost[i][j] = p.Cost
				bestFree = math.Min(bestFree, p.Cost)
			}
		}
		for j, c := range couriers {
			if p := pairs[i][j]; c.Finishing && p.OrderID != "" && mayHold(in.Held[o.ID], c, cfg) && p.Cost <= bestFree-cfg.HoldMarginS {
				cost[i][j] = p.Cost
			}
		}
		if len(all) > 0 {
			slices.SortStableFunc(all, func(a, b Pair) int {
				switch {
				case a.Cost < b.Cost:
					return -1
				case a.Cost > b.Cost:
					return 1
				}
				return 0
			})
			res.Ranked[o.ID] = all[:min(len(all), cfg.RankedMax)]
		}
	}
	for i, j := range match(cost, len(couriers)) {
		switch {
		case j < 0:
			res.Unmatched = append(res.Unmatched, orders[i].ID)
		case couriers[j].Finishing:
			res.Holds = append(res.Holds, pairs[i][j])
		default:
			res.Offers = append(res.Offers, pairs[i][j])
		}
	}
	return res
}

func mayHold(held float64, c Courier, cfg Config) bool {
	left := cfg.HoldSeconds - held
	if cfg.HoldStepS > left {
		return false
	}
	return !cfg.HoldOnlyIfFreeInBudget || c.FreeInS <= left
}
