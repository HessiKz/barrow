package main

import (
	"math"
	"slices"
)

type result struct {
	orders, unmatched, unfinished, conflicts int
	offers, refused, unanswered, holds       int
	opened                                   map[string]int
	wait                                     []float64 // order to pickup, seconds
	busy, online                             float64
	earnings                                 []float64 // per online hour
}

func (s *sim) collect() {
	end := float64((dayHours + drainHours) * 3600)
	for _, o := range s.orders {
		s.res.orders++
		switch {
		case o.courier < 0:
			s.res.unmatched++
		case o.pickedAt == 0:
			s.res.unfinished++
		default:
			s.res.wait = append(s.res.wait, o.pickedAt-o.at)
		}
	}
	for _, c := range s.cs {
		online := 0.0
		for _, p := range c.sessions {
			online += math.Max(0, math.Min(p[1], end)-p[0])
		}
		s.res.online += online
		s.res.busy += c.busy
		if online >= 3600 {
			s.res.earnings = append(s.res.earnings, c.earned/(online/3600))
		}
	}
}

// quantile interpolates; xs must be sorted.
func quantile(xs []float64, q float64) float64 {
	if len(xs) == 0 {
		return math.NaN()
	}
	i := q * float64(len(xs)-1)
	lo := int(i)
	hi := min(lo+1, len(xs)-1)
	return xs[lo] + (i-float64(lo))*(xs[hi]-xs[lo])
}

func spread(xs []float64) float64 {
	var sum, sq float64
	for _, x := range xs {
		sum += x
	}
	mean := sum / float64(len(xs))
	for _, x := range xs {
		sq += (x - mean) * (x - mean)
	}
	return math.Sqrt(sq/float64(len(xs))) / mean
}

// summary pools the seeds for the waits and keeps each seed's own numbers for
// the comparison.
type summary struct {
	median, p90, unmatched, busy, spread float64
	perSeed                              [][3]float64 // median, p90, unmatched %
	total                                result
}

func summarise(rs []result) summary {
	var out summary
	var all []float64
	out.total.opened = map[string]int{}
	for _, r := range rs {
		slices.Sort(r.wait)
		all = append(all, r.wait...)
		out.perSeed = append(out.perSeed, [3]float64{
			quantile(r.wait, 0.5) / 60, quantile(r.wait, 0.9) / 60, 100 * float64(r.unmatched) / float64(r.orders),
		})
		t := &out.total
		t.orders += r.orders
		t.unmatched += r.unmatched
		t.unfinished += r.unfinished
		t.conflicts += r.conflicts
		t.offers += r.offers
		t.refused += r.refused
		t.unanswered += r.unanswered
		t.holds += r.holds
		for k, v := range r.opened {
			t.opened[k] += v
		}
		t.busy += r.busy
		t.online += r.online
		out.spread += spread(r.earnings) / float64(len(rs))
	}
	slices.Sort(all)
	out.median, out.p90 = quantile(all, 0.5)/60, quantile(all, 0.9)/60
	out.unmatched = 100 * float64(out.total.unmatched) / float64(out.total.orders)
	out.busy = 100 * out.total.busy / out.total.online
	return out
}

// paired is the mean of a-b over the seeds and its standard error.
func paired(a, b [][3]float64, k int) (mean, se float64) {
	n := float64(len(a))
	for i := range a {
		mean += (a[i][k] - b[i][k]) / n
	}
	for i := range a {
		d := a[i][k] - b[i][k] - mean
		se += d * d
	}
	return mean, math.Sqrt(se / math.Max(1, n-1) / n)
}
