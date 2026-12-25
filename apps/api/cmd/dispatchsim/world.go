package main

import (
	"math"
	"math/rand/v2"

	"github.com/barrow/api/internal/dispatch"
)

// roll is a uniform draw tied to a subject, so every policy meets the same
// courier who feels the same way about the same order.
func roll(seed uint64, keys ...int) float64 {
	x := seed + 0x9e3779b97f4a7c15
	for _, k := range keys {
		x ^= uint64(k) + 0x9e3779b97f4a7c15
		x = (x ^ (x >> 30)) * 0xbf58476d1ce4e5b9
		x = (x ^ (x >> 27)) * 0x94d049bb133111eb
		x ^= x >> 31
	}
	return float64(x>>11) / (1 << 53)
}

func gauss(seed uint64, keys ...int) float64 {
	a, b := roll(seed, append(keys, 1)...), roll(seed, append(keys, 2)...)
	return math.Sqrt(-2*math.Log(1-a)) * math.Cos(2*math.Pi*b)
}

const (
	rollSilent = iota
	rollRefuse
	rollDelay
	rollFlaky
	rollAge
	rollTravel
	rollLate
	rollHandover
	rollLook
	rollDrift
)

type xy struct{ x, y float64 } // metres east and north

func (p xy) point() dispatch.Point {
	const lat, lng, m = 35.70, 51.40, 111195.0
	return dispatch.Point{Lat: lat + p.y/m, Lng: lng + p.x/(m*math.Cos(lat*math.Pi/180))}
}

func dist(a, b xy) float64 { return math.Hypot(a.x-b.x, a.y-b.y) }

func inCity(p xy) xy {
	return xy{math.Max(0, math.Min(citySide, p.x)), math.Max(0, math.Min(citySide, p.y))}
}

var districts = [2]xy{{1200, 3000}, {4800, 3000}}

func place(r *rand.Rand, sc scenario, shareA float64) (xy, int) {
	if !sc.twoDistricts {
		return xy{r.Float64() * citySide, r.Float64() * citySide}, 0
	}
	d := 0
	if r.Float64() >= shareA {
		d = 1
	}
	return inCity(xy{districts[d].x + r.NormFloat64()*600, districts[d].y + r.NormFloat64()*600}), d
}

type orderSpec struct {
	at, patience float64 // seconds
	tier         string
	from, to     xy
}

type courierSpec struct {
	tier     string
	start    xy
	district int
	radius   float64
	silent   bool
	flaky    bool // reports old positions
	speed    float64
	prefDest *xy
	sessions [][2]float64
}

type world struct {
	orders   []orderSpec
	couriers []courierSpec
}

// build draws everything that does not depend on the policy.
func build(sc scenario, seed uint64) world {
	var w world
	r := rand.New(rand.NewPCG(seed, 11))
	for h := range dayHours {
		rate := sc.ordersPerHour * hourWeight[h] / 3600
		for t := float64(h)*3600 + r.ExpFloat64()/rate; t < float64(h+1)*3600; t += r.ExpFloat64() / rate {
			from, _ := place(r, sc, 0.75)
			d, a := 300+r.ExpFloat64()*900, r.Float64()*2*math.Pi
			to := inCity(xy{from.x + d*math.Cos(a), from.y + d*math.Sin(a)})
			w.orders = append(w.orders, orderSpec{
				at: t, patience: 480 + r.Float64()*1020, tier: pickTier(r.Float64()), from: from, to: to,
			})
		}
	}
	// Each courier is online about half the time, in spells of about 3 hours.
	const on, off = 3 * 3600.0, 3 * 3600.0
	for i := range 2 * sc.couriers {
		c := courierSpec{
			// Fixed proportions, so that no run is left without some vehicle.
			tier:   pickTier(math.Mod(float64(i)*0.6180339887, 1)),
			radius: 2000 + r.Float64()*4000,
			silent: r.Float64() < sc.silentShare,
			flaky:  r.Float64() < 0.1,
			speed:  math.Exp(r.NormFloat64() * 0.12),
		}
		c.start, c.district = place(r, sc, 0.25)
		if r.Float64() < 0.2 {
			p, _ := place(r, sc, 0.5)
			c.prefDest = &p
		}
		online := r.Float64() < on/(on+off)
		for t := 0.0; t < (dayHours+drainHours)*3600; {
			mean := off
			if online {
				mean = on
			}
			d := r.ExpFloat64() * mean
			if online {
				c.sessions = append(c.sessions, [2]float64{t, t + d})
			}
			t, online = t+d, !online
		}
		w.couriers = append(w.couriers, c)
	}
	return w
}
