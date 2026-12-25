package maps

import (
	"math"
	"regexp"
	"slices"
	"strings"
)

// Distances from the picked point, in metres.
const (
	plaqueRadius = 20.0
	nearRadius   = 60.0
	mainRadius   = 250.0
)

var (
	smallRoads = map[string]bool{"residential": true, "living_street": true, "service": true, "footway": true, "path": true, "pedestrian": true, "unclassified": true}
	mainRoads  = map[string]bool{"tertiary": true, "secondary": true, "primary": true, "trunk": true}

	plaqueRe = regexp.MustCompile(`^[0-9]{1,4}(-[0-9]{1,3})?$`)

	// Postcodes, phone numbers, e-mail addresses and homes named after their owner.
	privateRe = regexp.MustCompile(`[۰-۹]{5}|@|^منزل `)

	numberRe = regexp.MustCompile(`^[۰-۹]+$`)

	// Slip roads carry the name of where they lead, not of where they are.
	rampRe = regexp.MustCompile(`^(خروجی|ورودی|دسترسی) `)

	// Nominatim writes a district as «منطقه ۱۱ شهر تهران».
	districtRe = regexp.MustCompile(`^(منطقه \S+) شهر .+$`)
)

// addr is an address from its largest part to its smallest.
type addr struct {
	city, state, town, district, neighbourhood string

	main   string // a larger street the small one branches off
	street string
	house  string
}

func (a addr) parts() []string {
	out := []string{a.city}
	if a.city == "" {
		out = []string{a.state, a.town}
	}
	out = append(out, a.district, a.neighbourhood, a.main, a.street)
	if a.street != "" && a.house != "" {
		out = append(out, "پلاک "+a.house)
	}
	return out
}

// full joins the parts, leaving out the label shown above them.
func (a addr) full(label string) string {
	parts := a.parts()
	for i, p := range parts {
		if p == label {
			parts[i] = ""
		}
	}
	return joinNonEmpty(parts...)
}

func (a addr) streetLabel() string {
	label := a.street
	// «۸» alone says nothing; the street it branches off, or its area, does.
	if numberRe.MatchString(label) {
		label = joinNonEmpty(firstNonEmpty(a.main, a.neighbourhood, a.district), label)
	}
	if a.house == "" {
		return label
	}
	return label + "، پلاک " + a.house
}

// area names a point by its smallest known area when nothing near it is named.
func (a addr) area() (SearchResult, bool) {
	a.main, a.street = "", ""
	var parts []string
	for _, p := range a.parts() {
		if p != "" && !slices.Contains(parts, p) {
			parts = append(parts, p)
		}
	}
	if len(parts) == 0 {
		return SearchResult{}, false
	}
	n := len(parts) - 1
	return SearchResult{Label: parts[n], Address: strings.Join(parts[:n], "، ")}, true
}

// small reports a street that a larger one should precede. A street known only
// from a house's address has no class, but an alley's name says what it is.
func small(street, class string) bool {
	if class == "" {
		return strings.HasPrefix(street, "کوچه") || strings.HasPrefix(street, "بن\u200cبست") || strings.HasPrefix(street, "بن بست")
	}
	return smallRoads[class]
}

// fa normalises a name; some features carry the capital's Latin name.
func fa(s string) string {
	s = NormalizeText(s)
	if strings.EqualFold(s, "tehran") {
		return "تهران"
	}
	return s
}

// part is an address part as shown, or "" when it must not be shown.
func part(s string) string {
	s = fa(s)
	if privateRe.MatchString(s) {
		return ""
	}
	return districtRe.ReplaceAllString(s, "$1")
}

// streetPart is a street's name as shown, or "" when it does not say where one is.
func streetPart(s string) string {
	s = part(s)
	if rampRe.MatchString(s) {
		return ""
	}
	return s
}

// cityPart leaves out a rural division («بخش …»), which is not a city.
func cityPart(s string) string {
	s = part(s)
	if strings.HasPrefix(s, "بخش ") {
		return ""
	}
	return s
}

// houseNumber is a plausible plaque in Persian digits, or "".
func houseNumber(s string) string {
	s = strings.Map(func(r rune) rune {
		switch {
		case r >= '۰' && r <= '۹':
			return '0' + r - '۰'
		case r >= '٠' && r <= '٩':
			return '0' + r - '٠'
		}
		return r
	}, strings.TrimSpace(s))
	if !plaqueRe.MatchString(s) {
		return ""
	}
	return NormalizeText(s)
}

// haversine is the distance between two points in metres.
func haversine(lat1, lng1, lat2, lng2 float64) float64 {
	const rad = math.Pi / 180
	dLat, dLng := (lat2-lat1)*rad, (lng2-lng1)*rad
	h := math.Pow(math.Sin(dLat/2), 2) + math.Cos(lat1*rad)*math.Cos(lat2*rad)*math.Pow(math.Sin(dLng/2), 2)
	return 2 * 6371000 * math.Asin(math.Sqrt(h))
}
