package main

// Scenarios and behaviour numbers are assumptions, not measurements. They were
// fixed before the first comparison of the policies.

type scenario struct {
	name          string
	ordersPerHour float64 // average over the day
	couriers      int     // average number online
	silentShare   float64 // couriers who seldom answer anything
	twoDistricts  bool    // orders mostly in one, couriers mostly in the other
}

var scenarios = []scenario{
	{name: "quiet", ordersPerHour: 6, couriers: 30},
	{name: "normal", ordersPerHour: 28, couriers: 40},
	{name: "rush", ordersPerHour: 60, couriers: 45},
	{name: "few-couriers", ordersPerHour: 20, couriers: 12},
	{name: "uneven-districts", ordersPerHour: 28, couriers: 40, twoDistricts: true},
	{name: "silent-couriers", ordersPerHour: 28, couriers: 40, silentShare: 0.4},
}

const (
	dayStartHour = 8
	dayHours     = 14
	drainHours   = 2
	citySide     = 6000.0 // metres
)

// hourWeight shapes arrivals over 08:00 to 22:00; its mean is 1.
var hourWeight = [dayHours]float64{0.5, 0.7, 0.9, 1.2, 1.6, 1.5, 1.0, 0.7, 0.7, 0.9, 1.2, 1.5, 1.0, 0.6}

var tiers = []string{"on_foot", "two_wheel", "hand_cart", "four_wheel"}
var tierShare = []float64{0.4, 0.3, 0.2, 0.1}

func pickTier(u float64) string {
	for i, s := range tierShare {
		if u < s {
			return tiers[i]
		}
		u -= s
	}
	return tiers[0]
}
