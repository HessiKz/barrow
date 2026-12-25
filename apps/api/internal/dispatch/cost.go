package dispatch

import "math"

func staleness(fixAgeS float64, cfg Config) float64 {
	return cfg.StalePerS * math.Max(0, fixAgeS-cfg.StaleFreeS)
}

// answerRisk is the smoothed share of unanswered offers, as if every courier
// had already answered two and missed one. Refusals are answers.
func answerRisk(offers, unanswered int, cfg Config) float64 {
	offers = max(offers, 0)
	unanswered = min(max(unanswered, 0), offers)
	return cfg.RiskMaxS * float64(unanswered+1) / float64(offers+3)
}

func idleCredit(idleS float64, cfg Config) float64 {
	if cfg.IdleRampS <= 0 || idleS <= 0 {
		return 0
	}
	return cfg.IdleMaxS * math.Min(1, idleS/cfg.IdleRampS)
}

func wayHome(dropoff Point, prefDest *Point, cfg Config) float64 {
	if prefDest == nil || Meters(dropoff, *prefDest) > cfg.WayHomeMeters {
		return 0
	}
	return cfg.WayHomeS
}

// valueCredit is how much more a courier is worth at the drop-off than where
// they are now. An unknown value (NaN) on either side gives no signal.
func valueCredit(in Input, o Order, c Courier, etaS float64, cfg Config) float64 {
	if in.Value == nil || cfg.ValueWeight == 0 {
		return 0
	}
	from := c.At
	if c.Finishing {
		from = c.FreeAt
	}
	arrive := in.Now.Add(seconds(etaS + Estimate(o.Tier, o.Pickup, o.Dropoff).Seconds))
	v := cfg.ValueWeight * (in.Value(o.Dropoff, arrive) - in.Value(from, in.Now))
	if math.IsNaN(v) {
		return 0
	}
	return math.Max(-cfg.ValueLimitS, math.Min(cfg.ValueLimitS, v))
}

// price returns the pair for a courier who passes the hard rules.
func price(in Input, o Order, c Courier, cfg Config) (Pair, bool) {
	if c.Tier != o.Tier || c.FixAgeS > cfg.MaxFixAgeS || (in.Allowed != nil && !in.Allowed(o.ID, c.ID)) {
		return Pair{}, false
	}
	var leg Leg
	switch {
	case in.Leg != nil:
		leg = in.Leg(o, c)
	case c.Finishing:
		leg = Estimate(c.Tier, c.FreeAt, o.Pickup)
	default:
		leg = Estimate(c.Tier, c.At, o.Pickup)
	}
	eta := leg.Seconds
	if f := cfg.ETAFactor[c.Tier]; f > 0 {
		eta *= f
	}
	if c.Finishing {
		eta += math.Max(0, c.FreeInS)
	}
	limit, limited := cfg.MaxETAS[o.Tier]
	if math.IsNaN(eta) || math.IsInf(eta, 0) || eta < 0 || (limited && eta > limit) {
		return Pair{}, false
	}
	parts := CostParts{
		ETA:       eta,
		Staleness: staleness(c.FixAgeS, cfg),
		Risk:      answerRisk(c.Offers, c.Unanswered, cfg),
		Idle:      idleCredit(c.IdleS, cfg),
		WayHome:   wayHome(o.Dropoff, c.PrefDest, cfg),
		Value:     valueCredit(in, o, c, eta, cfg),
	}
	return Pair{OrderID: o.ID, CourierID: c.ID, Leg: leg, ETAS: eta, Cost: parts.Total(), Parts: parts}, true
}
