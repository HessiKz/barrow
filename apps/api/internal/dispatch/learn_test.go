package dispatch

import (
	"math"
	"testing"
)

func trips(n int, ratio float64) []Trip {
	out := make([]Trip, n)
	for i := range out {
		out[i] = Trip{RealS: 100 * ratio, PredictedS: 100}
	}
	return out
}

func TestCorrectionFactor(t *testing.T) {
	check := func(name string, in []Trip, f float64, n int) {
		t.Helper()
		gf, gn := CorrectionFactor(in)
		if math.Abs(gf-f) > 1e-9 || gn != n {
			t.Errorf("%s: %v %d", name, gf, gn)
		}
	}
	check("none", nil, 1, 0)
	check("29", trips(29, 1.5), 1, 29)
	check("30", trips(30, 1.5), 1.5, 30)
	check("floor", trips(30, 0.1), 0.7, 30)
	check("ceiling", trips(30, 9), 2.0, 30)
	check("only the newest 200", append(trips(500, 2), trips(200, 1.2)...), 1.2, 200)
	check("junk skipped", append(trips(30, 1.1), Trip{-1, 10}, Trip{10, 0}), 1.1, 30)
	check("median ignores outliers", append(trips(31, 1), trips(29, 50)...), 1, 60)
}

func TestValues(t *testing.T) {
	a, b := at(0, 0), at(0, 5000)
	var trs []Transition
	for range 30 {
		// From a a paid trip to b; in b only waiting.
		trs = append(trs,
			Transition{From: a, To: b, Start: t0, DurationS: 600, Reward: 100},
			Transition{From: b, To: b, Start: t0, DurationS: 600})
	}
	v := LearnValues(trs, 1000)
	near(t, "a", v.At(a, t0), 100)
	near(t, "b", v.At(b, t0), 0)
	if !math.IsNaN(v.At(at(9000, 0), t0)) {
		t.Error("unknown cell has a value")
	}
	if !math.IsNaN(LearnValues(trs[:58], 1000).At(a, t0)) {
		t.Error("29 samples used")
	}
	near(t, "bounded", LearnValues(trs, 40).At(a, t0), 40)
	// A loop that always pays: 100/(1-0.9), held to the bound.
	loop := make([]Transition, 30)
	for i := range loop {
		loop[i] = Transition{From: a, To: a, Start: t0, DurationS: 600, Reward: 100}
	}
	if got := LearnValues(loop, 5000).At(a, t0); math.Abs(got-1000) > 0.1 {
		t.Errorf("loop = %v", got)
	}
}
