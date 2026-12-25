package dispatch

import (
	"fmt"
	"math"
	"slices"
	"time"
)

const (
	factorWindow     = 200
	factorMinSamples = 30
	factorMin        = 0.7
	factorMax        = 2.0

	valueMinSamples = 30
	cellLat         = 0.009 // about 1 km
	cellLng         = 0.011 // about 1 km at 35 degrees north
	bucketHours     = 4
	discount        = 0.9 // per 10 minutes
	sweeps          = 100
)

// Trip is one accept-to-pickup. PredictedS is Leg.Seconds, before correction.
type Trip struct{ RealS, PredictedS float64 }

// CorrectionFactor is the median of real over predicted for one vehicle, from
// the newest 200 trips (the slice is oldest first). It is 1 under 30 samples.
func CorrectionFactor(trips []Trip) (factor float64, samples int) {
	trips = trips[max(0, len(trips)-factorWindow):]
	var r []float64
	for _, t := range trips {
		if q := t.RealS / t.PredictedS; t.RealS > 0 && t.PredictedS > 0 && !math.IsInf(q, 0) {
			r = append(r, q)
		}
	}
	if len(r) < factorMinSamples {
		return 1, len(r)
	}
	slices.Sort(r)
	m := (r[(len(r)-1)/2] + r[len(r)/2]) / 2
	return math.Max(factorMin, math.Min(factorMax, m)), len(r)
}

// Cell names the roughly 1 km square holding p.
func Cell(p Point) string {
	return fmt.Sprintf("%d:%d", int(math.Floor(p.Lat/cellLat)), int(math.Floor(p.Lng/cellLng)))
}

// HourBucket is the 4-hour block of the day in Tehran time.
func HourBucket(at time.Time) int {
	return at.In(time.FixedZone("IRST", 3*3600+1800)).Hour() / bucketHours
}

// Transition is a delivered trip (with its reward) or a stretch of idle time
// (From and To alike, reward 0).
type Transition struct {
	From, To  Point
	Start     time.Time
	DurationS float64
	Reward    float64
}

type ValueKey struct {
	Cell   string
	Bucket int
}

type ValueEntry struct {
	Value   float64
	Samples int
}

type ValueTable map[ValueKey]ValueEntry

func keyOf(p Point, at time.Time) ValueKey { return ValueKey{Cell(p), HourBucket(at)} }

// LearnValues solves the temporal-difference equations of the transitions:
// V(s) is the mean of reward + discount * V(next) over the transitions from s.
// Every value stays between 0 and bound.
func LearnValues(trs []Transition, bound float64) ValueTable {
	type step struct {
		from, to       ValueKey
		reward, weight float64
	}
	var steps []step
	t := ValueTable{}
	for _, tr := range trs {
		if !(tr.DurationS > 0) || math.IsNaN(tr.Reward) || math.IsInf(tr.Reward, 0) {
			continue
		}
		s := step{keyOf(tr.From, tr.Start), keyOf(tr.To, tr.Start.Add(seconds(tr.DurationS))),
			tr.Reward, math.Pow(discount, tr.DurationS/600)}
		steps = append(steps, s)
		e := t[s.from]
		e.Samples++
		t[s.from] = e
	}
	for range sweeps {
		sum := make(map[ValueKey]float64, len(t))
		for _, s := range steps {
			sum[s.from] += s.reward + s.weight*t[s.to].Value
		}
		for k, e := range t {
			e.Value = math.Max(0, math.Min(bound, sum[k]/float64(e.Samples)))
			t[k] = e
		}
	}
	return t
}

// At is the value of being at p at the given time, NaN when the cell has too
// few samples. It has the shape of Input.Value.
func (t ValueTable) At(p Point, at time.Time) float64 {
	e, ok := t[keyOf(p, at)]
	if !ok || e.Samples < valueMinSamples {
		return math.NaN()
	}
	return e.Value
}
