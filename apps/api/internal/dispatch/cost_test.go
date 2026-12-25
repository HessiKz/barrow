package dispatch

import (
	"math"
	"testing"
	"time"
)

var t0 = time.Date(2026, 3, 1, 12, 0, 0, 0, time.UTC)

// at returns a point north and east of a made-up origin, in metres.
func at(north, east float64) Point {
	return Point{35.70 + north/111195, 51.40 + east/(111195*math.Cos(35.70*math.Pi/180))}
}

func near(t *testing.T, name string, got, want float64) {
	t.Helper()
	if math.Abs(got-want) > 1e-6 {
		t.Errorf("%s = %v, want %v", name, got, want)
	}
}

func TestCostParts(t *testing.T) {
	c := DefaultConfig()
	near(t, "design idle credit", c.IdleMaxS, 20)
	near(t, "design hold", c.HoldSeconds, 0)
	c.IdleMaxS = 90
	near(t, "fresh", staleness(0, c), 0)
	near(t, "at 30 s", staleness(30, c), 0)
	near(t, "at 120 s", staleness(120, c), 45)
	near(t, "new courier", answerRisk(0, 0, c), 40)
	near(t, "always answers", answerRisk(20, 0, c), 120.0/23)
	near(t, "never answers", answerRisk(20, 20, c), 120.0*21/23)
	near(t, "bad counts", answerRisk(2, 9, c), 120.0*3/5)
	near(t, "negative", answerRisk(-1, -1, c), 40)
	near(t, "idle 0", idleCredit(0, c), 0)
	near(t, "idle half", idleCredit(1350, c), 45)
	near(t, "idle full", idleCredit(2700, c), 90)
	near(t, "idle long", idleCredit(1e6, c), 90)
	home := at(0, 0)
	near(t, "no preference", wayHome(home, nil, c), 0)
	near(t, "inside 2 km", wayHome(at(0, 1990), &home, c), 120)
	near(t, "outside 2 km", wayHome(at(0, 2020), &home, c), 0)
}

func TestValueCredit(t *testing.T) {
	cfg := DefaultConfig()
	o := Order{ID: "o", Tier: "on_foot", Pickup: at(0, 0), Dropoff: at(0, 3000)}
	c := Courier{ID: "c", Tier: "on_foot", At: at(0, -100)}
	table := func(to, from float64) Input {
		return Input{Now: t0, Value: func(p Point, _ time.Time) float64 {
			if p == o.Dropoff {
				return to
			}
			return from
		}}
	}
	near(t, "weight 0", valueCredit(table(1000, 0), o, c, 60, cfg), 0)
	cfg.ValueWeight = 2
	near(t, "plain", valueCredit(table(30, 20), o, c, 60, cfg), 20)
	near(t, "upper", valueCredit(table(1000, 0), o, c, 60, cfg), 60)
	near(t, "lower", valueCredit(table(0, 1000), o, c, 60, cfg), -60)
	near(t, "unknown cell", valueCredit(table(math.NaN(), 5), o, c, 60, cfg), 0)
	near(t, "no table", valueCredit(Input{}, o, c, 60, cfg), 0)
}

func TestHardRules(t *testing.T) {
	cfg := DefaultConfig()
	o := Order{ID: "o", Tier: "on_foot", Pickup: at(0, 0), Dropoff: at(0, 500)}
	c := Courier{ID: "c", Tier: "on_foot", At: at(0, 100)}
	leg := func(s float64) Input {
		return Input{Leg: func(Order, Courier) Leg { return Leg{Seconds: s, Source: "road"} }}
	}
	check := func(name string, in Input, c Courier, want bool) {
		t.Helper()
		if _, ok := price(in, o, c, cfg); ok != want {
			t.Errorf("%s: eligible = %v", name, ok)
		}
	}
	check("at limit", leg(1200), c, true)
	check("over limit", leg(1201), c, false)
	check("not a number", leg(math.NaN()), c, false)
	old, other, fin := c, c, c
	old.FixAgeS = 121
	check("old fix", leg(60), old, false)
	other.Tier = "two_wheel"
	check("other vehicle", leg(60), other, false)
	fin.Finishing, fin.FreeInS, fin.FreeAt = true, 1200, at(0, 50)
	check("finishing counts the wait", leg(1), fin, false)
	in := leg(60)
	in.Allowed = func(string, string) bool { return false }
	check("not allowed", in, c, false)

	cfg.ETAFactor = map[string]float64{"on_foot": 1.5}
	fin.FreeInS = 100
	p, _ := price(leg(200), o, fin, cfg)
	near(t, "factor then wait", p.ETAS, 400)
	near(t, "raw leg kept", p.Leg.Seconds, 200)
	check("factor over limit", leg(900), c, false)
}

func TestEstimate(t *testing.T) {
	l := Estimate("on_foot", at(0, 0), at(1000, 0))
	if l.Meters < 1299 || l.Meters > 1301 || math.Abs(l.Seconds-1040) > 1 || l.Source != "estimate" {
		t.Errorf("got %+v", l)
	}
}
