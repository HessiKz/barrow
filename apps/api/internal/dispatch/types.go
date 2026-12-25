// Package dispatch decides which courier is offered which order. It is pure:
// no database, no network and no clock of its own.
//
// Contract with the caller:
//   - Input.Leg returns the raw travel time, before any correction. For a
//     finishing courier it is measured from FreeAt, without FreeInS; Plan adds
//     FreeInS and applies Config.ETAFactor itself. Pair.ETAS is the result.
//   - Input.Couriers have already passed the account rules in SQL. Plan checks
//     vehicle, position age, pickup ETA limit and Input.Allowed.
//   - Start from DefaultConfig and override; zero fields are not defaulted.
package dispatch

import (
	"math"
	"time"
)

type Point struct{ Lat, Lng float64 }

type Order struct {
	ID, Tier        string
	Pickup, Dropoff Point
	WaitS           float64 // since the search started
	CreatedAt       time.Time
}

type Courier struct {
	ID, Tier           string
	At                 Point
	FixAgeS, IdleS     float64
	Finishing          bool    // on a trip, free soon
	FreeInS            float64 // Finishing: time until free, handover included
	FreeAt             Point   // Finishing: where
	Offers, Unanswered int     // last 20 offers
	PrefDest           *Point
}

type Leg struct {
	Seconds float64
	Meters  int
	Source  string // "road" or "estimate"
}

// CostParts are all in seconds. ETA, Staleness and Risk add to the cost; Idle,
// WayHome and Value are credits taken from it (Value may be negative).
type CostParts struct{ ETA, Staleness, Risk, Idle, WayHome, Value float64 }

func (p CostParts) Total() float64 {
	return p.ETA + p.Staleness + p.Risk - p.Idle - p.WayHome - p.Value
}

type Pair struct {
	OrderID, CourierID string
	Leg                Leg
	ETAS, Cost         float64
	Parts              CostParts
}

type Input struct {
	Orders   []Order
	Couriers []Courier
	Allowed  func(orderID, courierID string) bool // nil: all
	Leg      func(o Order, c Courier) Leg         // nil: Estimate
	Value    func(p Point, at time.Time) float64  // nil: no value signal
	Now      time.Time
	Held     map[string]float64 // seconds each order was already held
}

type Result struct {
	Offers    []Pair
	Holds     []Pair
	Unmatched []string
	Ranked    map[string][]Pair // best 10 per order, for the log
}

// Config holds the dispatch_config row and the fixed numbers of the design.
type Config struct {
	OfferSeconds  int
	MaxRounds     int
	SearchSeconds int
	HoldSeconds   float64
	ValueWeight   float64

	HoldStepS   float64 // how long one hold lasts
	HoldMarginS float64 // how much better a finishing courier must be

	// HoldOnlyIfFreeInBudget is not in the design and is off. It exists so the
	// simulator can measure it.
	HoldOnlyIfFreeInBudget bool

	MaxFixAgeS    float64
	MaxETAS       map[string]float64 // by tier
	ETAFactor     map[string]float64 // learned correction by tier; missing is 1
	StaleFreeS    float64
	StalePerS     float64
	RiskMaxS      float64
	IdleMaxS      float64
	IdleRampS     float64
	WayHomeS      float64
	WayHomeMeters float64
	ValueLimitS   float64
	RankedMax     int
}

func DefaultConfig() Config {
	return Config{
		OfferSeconds: 30, MaxRounds: 4, SearchSeconds: 120, HoldSeconds: 0,
		HoldStepS: 5, HoldMarginS: 60,
		MaxFixAgeS: 120,
		MaxETAS: map[string]float64{
			"on_foot": 20 * 60, "two_wheel": 20 * 60, "hand_cart": 25 * 60, "four_wheel": 30 * 60,
		},
		StaleFreeS: 30, StalePerS: 0.5, RiskMaxS: 120,
		IdleMaxS: 20, IdleRampS: 45 * 60,
		WayHomeS: 120, WayHomeMeters: 2000,
		ValueLimitS: 60, RankedMax: 10,
	}
}

const detour = 1.3

// SpeedKMH is the assumed travel speed of a vehicle tier.
func SpeedKMH(tier string) float64 {
	switch tier {
	case "on_foot":
		return 4.5
	case "two_wheel":
		return 12
	case "hand_cart":
		return 3.8
	}
	return 3.5
}

// Meters is the straight-line distance between two points.
func Meters(a, b Point) float64 {
	const r = 6371000
	rad := math.Pi / 180
	dLat, dLng := (b.Lat-a.Lat)*rad, (b.Lng-a.Lng)*rad
	h := math.Pow(math.Sin(dLat/2), 2) + math.Cos(a.Lat*rad)*math.Cos(b.Lat*rad)*math.Pow(math.Sin(dLng/2), 2)
	return 2 * r * math.Asin(math.Sqrt(h))
}

// Estimate is the travel time without a road network.
func Estimate(tier string, from, to Point) Leg {
	d := Meters(from, to) * detour
	return Leg{Seconds: d / (SpeedKMH(tier) / 3.6), Meters: int(math.Round(d)), Source: "estimate"}
}
