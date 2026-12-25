// Command dispatchsim compares dispatch policies on made-up days. No network,
// no database; the same seeds give the same numbers.
package main

import (
	"flag"
	"fmt"
	"io"
	"os"

	"github.com/barrow/api/internal/dispatch"
)

// The pass rule uses the last two; the first ones show how much the gain over
// today rests on how often couriers look at the open list.
var policies = []policy{
	{name: "first-tap-10s", look: 10},
	{name: "first-tap-20s", look: 20},
	{name: "first-tap-45s", look: 45},
	{name: "nearest", offers: true},
	{name: "batch", offers: true, batch: true},
}

// variants are not part of the design; they show what each rule costs.
var variants = []policy{
	{name: "batch-hold60", offers: true, batch: true, tune: func(c *dispatch.Config) { c.HoldSeconds = 60 }},
	{name: "batch-hold240-free", offers: true, batch: true, tune: func(c *dispatch.Config) {
		c.HoldSeconds, c.HoldOnlyIfFreeInBudget = 240, true
	}},
	{name: "batch-eta-only", offers: true, batch: true, tune: func(c *dispatch.Config) {
		c.StalePerS, c.RiskMaxS, c.IdleMaxS, c.WayHomeS = 0, 0, 0, 0
	}},
}

func compare(w io.Writer, sc scenario, pols []policy, from, seeds int) []summary {
	fmt.Fprintf(w, "\n%s: %.0f orders/h, about %d couriers online, seeds %d-%d\n", sc.name, sc.ordersPerHour, sc.couriers, from, from+seeds-1)
	fmt.Fprintf(w, "%-19s %7s %7s %7s %6s %7s %9s | %6s %6s %6s %6s  %s\n", "policy", "med min", "p90 min", "no cour", "busy",
		"spread", "conflicts", "offers", "refus", "silent", "holds", "opened because")
	var out []summary
	for _, p := range pols {
		var rs []result
		for seed := range seeds {
			rs = append(rs, run(sc, p, uint64(from+seed)))
		}
		s := summarise(rs)
		out = append(out, s)
		t, n := s.total, float64(s.total.orders)
		why := ""
		if p.offers {
			for _, k := range []string{"nobody fits", "taken", "rounds", "time"} {
				why += fmt.Sprintf("%s %.0f%%  ", k, 100*float64(t.opened[k])/n)
			}
		}
		fmt.Fprintf(w, "%-19s %7.2f %7.2f %6.2f%% %5.1f%% %7.3f %9d | %6.2f %6.2f %6.2f %6.2f  %s\n", p.name, s.median, s.p90, s.unmatched, s.busy,
			s.spread, t.conflicts, float64(t.offers)/n, float64(t.refused)/n, float64(t.unanswered)/n, float64(t.holds)/n, why)
	}
	return out
}

func main() {
	only := flag.String("scenario", "", "run one scenario")
	seeds := flag.Int("seeds", 20, "seeds per scenario")
	from := flag.Int("from", 1, "first seed")
	ablate := flag.Bool("variants", false, "also run variants outside the design")
	supply := flag.Float64("couriers", 1, "multiply every scenario's couriers, to check sensitivity")
	flag.Parse()
	pols := policies
	if *ablate {
		pols = append(append([]policy(nil), policies...), variants...)
	}
	found := false
	for _, sc := range scenarios {
		if *only != "" && sc.name != *only {
			continue
		}
		found = true
		sc.couriers = int(float64(sc.couriers) * *supply)
		out := compare(os.Stdout, sc, pols, *from, *seeds)
		// batch and nearest, in the order of policies.
		n := len(policies)
		verdict(os.Stdout, sc, out[n-1], out[n-2])
	}
	if !found {
		fmt.Fprintln(os.Stderr, "no such scenario")
		os.Exit(2)
	}
}

// verdict applies the design's pass rule to one scenario.
func verdict(w io.Writer, sc scenario, batch, near summary) {
	mustBeat := sc.name == "rush" || sc.name == "uneven-districts"
	pass := true
	fmt.Fprint(w, "batch - nearest (mean of per-seed differences, ± standard error):")
	for k, name := range []string{"median min", "p90 min", "no courier %"} {
		d, se := paired(batch.perSeed, near.perSeed, k)
		fmt.Fprintf(w, "  %s %+.2f±%.2f", name, d, se)
	}
	for _, v := range [][2]float64{{batch.median, near.median}, {batch.p90, near.p90}, {batch.unmatched, near.unmatched}} {
		if v[0] > v[1] || (mustBeat && v[0] >= v[1]) {
			pass = false
		}
	}
	rule := "not worse"
	if mustBeat {
		rule = "better"
	}
	fmt.Fprintf(w, "\nrule (%s on all three, pooled): %v\n", rule, map[bool]string{true: "PASS", false: "FAIL"}[pass])
	fmt.Fprint(w, "batch against nearest beyond two standard errors:")
	for k, name := range []string{"median", "p90", "no courier"} {
		d, se := paired(batch.perSeed, near.perSeed, k)
		is := "no difference"
		switch {
		case d > 2*se:
			is = "worse"
		case d < -2*se:
			is = "better"
		}
		fmt.Fprintf(w, "  %s: %s", name, is)
	}
	fmt.Fprintln(w)
}
