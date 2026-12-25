package maps

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
)

// ph is one Photon feature as /api and /reverse return it.
func ph(props string, lng, lat float64) string {
	return fmt.Sprintf(`{"type":"Feature","properties":{%s},"geometry":{"type":"Point","coordinates":[%v,%v]}}`, props, lng, lat)
}

func photonFixture(t *testing.T, features ...string) []photonFeature {
	t.Helper()
	var res struct {
		Features []photonFeature `json:"features"`
	}
	if err := json.Unmarshal([]byte(`{"features":[`+strings.Join(features, ",")+`]}`), &res); err != nil {
		t.Fatal(err)
	}
	return res.Features
}

const (
	ferdows  = `"locality":"فردوس","district":"منطقه ۵","city":"تهران","county":"شهرستان تهران","state":"استان تهران","countrycode":"IR"`
	tehran11 = `"locality":"میدان حر","district":"منطقه ۱۱","city":"تهران","county":"شهرستان تهران","state":"استان تهران","countrycode":"IR"`
	jolfa    = `"locality":"جلفا","district":"منطقه ۵","city":"اصفهان","county":"شهرستان اصفهان","state":"استان اصفهان","countrycode":"IR"`
	shiraz8  = `"district":"منطقه ۸","city":"شیراز","county":"شهرستان شیراز","state":"استان فارس","countrycode":"IR"`

	golestan = `"osm_type":"W","osm_key":"highway","osm_value":"residential","type":"street","name":"کوچه گلستان",` + ferdows
	kashani  = `"osm_type":"W","osm_key":"highway","osm_value":"secondary","type":"street","name":"بلوار آیت الله کاشانی",` + ferdows
	imam     = `"osm_type":"W","osm_key":"highway","osm_value":"primary","type":"street","name":"خیابان امام خمینی",` + tehran11
)

// house is an address point with the postcode Photon gives it, never to be shown.
func house(number, street, area string) string {
	return `"osm_type":"N","osm_key":"place","osm_value":"house","type":"house","housenumber":"` + number +
		`","street":"` + street + `","postcode":"1481813111",` + area
}

func TestStreetLevel(t *testing.T) {
	// 0.0001° of latitude is 11 m.
	const lat, lng = 35.7, 51.4
	far := []string{ph(golestan, lng+0.0012, lat+0.0004), ph(kashani, lng-0.005, lat+0.0021)}
	alley := "تهران، منطقه ۵، فردوس، بلوار آیت الله کاشانی، کوچه گلستان"
	for _, c := range []struct {
		name           string
		lat, lng       float64
		features       []string
		label, address string
	}{
		{"plaque 11 m away, main street before the alley", lat, lng,
			append([]string{ph(house("12", "کوچه گلستان", ferdows), lng, lat+0.0001)}, far...),
			"کوچه گلستان، پلاک ۱۲", alley + "، پلاک ۱۲"},
		{"plaque with a dash 17 m away", lat, lng,
			append([]string{ph(house("12-3", "کوچه گلستان", ferdows), lng, lat+0.00015)}, far...),
			"کوچه گلستان، پلاک ۱۲-۳", alley + "، پلاک ۱۲-۳"},
		{"house 22 m away gives no plaque", lat, lng,
			append([]string{ph(house("12", "کوچه گلستان", ferdows), lng, lat+0.0002)}, far...),
			"کوچه گلستان", alley},
		{"five digits are no plaque", lat, lng,
			append([]string{ph(house("۱۲۳۴۵", "کوچه گلستان", ferdows), lng, lat+0.0001)}, far...),
			"کوچه گلستان", alley},
		{"house on another street gives no plaque, however far the street's centre", lat, lng,
			[]string{far[0], ph(house("5", "کوچه نسترن", ferdows), lng, lat+0.00008), far[1]},
			"کوچه گلستان", alley},
		{"main street listed after a house 300 m away is too far", lat, lng,
			[]string{far[0], ph(house("7", "کوچه گلستان", ferdows), lng, lat+0.0027), far[1]},
			"کوچه گلستان", "تهران، منطقه ۵، فردوس، کوچه گلستان"},
		{"large street needs nothing before it", 35.6893, 51.3905,
			[]string{ph(imam, 51.395, 35.689), ph(`"osm_type":"W","osm_key":"highway","osm_value":"tertiary","type":"street","name":"خیابان قزوین",`+tehran11, 51.388, 35.687)},
			"خیابان امام خمینی", "تهران، منطقه ۱۱، میدان حر، خیابان امام خمینی"},
		{"nothing named within 60 m", lat, lng,
			[]string{ph(`"osm_type":"N","osm_key":"shop","osm_value":"bakery","type":"house","name":"نانوایی بربری","street":"خیابان ولیعصر","district":"منطقه ۶","city":"تهران","state":"استان تهران"`, lng, lat+0.0007)},
			"نزدیک نانوایی بربری", "تهران، منطقه ۶"},
		{"named place within 60 m without a street", lat, lng,
			[]string{ph(`"osm_type":"N","osm_key":"amenity","osm_value":"place_of_worship","type":"house","name":"مسجد امام حسن",`+ferdows, lng, lat+0.0003)},
			"مسجد امام حسن", "تهران، منطقه ۵، فردوس"},
		{"Isfahan", 32.64, 51.66,
			[]string{
				ph(house("۴۵", "کوچه شهید رجایی", jolfa), 51.66, 32.64015),
				ph(`"osm_type":"W","osm_key":"highway","osm_value":"residential","type":"street","name":"کوچه شهید رجایی",`+jolfa, 51.6605, 32.6403),
				ph(`"osm_type":"W","osm_key":"highway","osm_value":"tertiary","type":"street","name":"خیابان نظر شرقی",`+jolfa, 51.658, 32.6412),
			},
			"کوچه شهید رجایی، پلاک ۴۵", "اصفهان، منطقه ۵، جلفا، خیابان نظر شرقی، کوچه شهید رجایی، پلاک ۴۵"},
		{"road outside any city", 33.579, 51.605,
			[]string{ph(`"osm_type":"W","osm_key":"highway","osm_value":"unclassified","type":"street","name":"جاده ابیانه","county":"شهرستان نطنز","state":"استان اصفهان","countrycode":"IR"`, 51.61, 33.58)},
			"جاده ابیانه", "استان اصفهان، جاده ابیانه"},
		{"no district", 29.6213, 52.542,
			[]string{ph(`"osm_type":"W","osm_key":"highway","osm_value":"tertiary","type":"street","name":"خیابان زند","city":"شیراز","countrycode":"IR"`, 52.545, 29.621)},
			"خیابان زند", "شیراز، خیابان زند"},
		{"phone number is no name; Latin Tehran", lat, lng,
			[]string{ph(`"osm_type":"N","osm_key":"shop","osm_value":"mobile_phone","type":"house","name":"09121234567","district":"منطقه ۲","city":"Tehran"`, lng, lat+0.00005)},
			"منطقه ۲", "تهران"},
		{"nothing named and no area", lat, lng,
			[]string{ph(`"osm_type":"W","osm_key":"building","osm_value":"yes","type":"house"`, lng, lat+0.0001)},
			"", ""},
	} {
		t.Run(c.name, func(t *testing.T) {
			r, ok := streetLevel(photonFixture(t, c.features...), c.lat, c.lng)
			if ok != (c.label != "") || r.Label != c.label || r.Address != c.address {
				t.Fatalf("got %q, %q, %v", r.Label, r.Address, ok)
			}
		})
	}
}

func TestNominatimReverse(t *testing.T) {
	const golestan12 = `"osm_type":"node","category":"place","type":"house","name":"","address":{"house_number":"12","road":"کوچه گلستان","neighbourhood":"فردوس","quarter":"ناحیه ۳","suburb":"منطقه ۵ شهر تهران","city":"تهران","state":"استان تهران","postcode":"1481813111","country":"ایران","country_code":"ir"}}`
	for _, c := range []struct {
		name, place    string
		lat, lng       float64
		label, address string
	}{
		{"house 11 m away", `{"lat":"35.7001","lon":"51.4",` + golestan12, 35.7, 51.4,
			"کوچه گلستان، پلاک ۱۲", "تهران، منطقه ۵، فردوس، کوچه گلستان، پلاک ۱۲"},
		{"house 33 m away", `{"lat":"35.7003","lon":"51.4",` + golestan12, 35.7, 51.4,
			"کوچه گلستان", "تهران، منطقه ۵، فردوس، کوچه گلستان"},
		{"shop 78 m away", `{"osm_type":"node","category":"shop","type":"bakery","lat":"35.7007","lon":"51.4","name":"نانوایی بربری","address":{"shop":"نانوایی بربری","road":"خیابان ولیعصر","suburb":"منطقه ۶ شهر تهران","city":"تهران","state":"استان تهران"}}`, 35.7, 51.4,
			"نزدیک نانوایی بربری", "تهران، منطقه ۶"},
		{"street whose centre is far", `{"osm_type":"way","category":"highway","type":"primary","lat":"35.695","lon":"51.41","name":"خیابان امام خمینی","address":{"road":"خیابان امام خمینی","neighbourhood":"میدان حر","quarter":"ناحیه ۳","suburb":"منطقه ۱۱ شهر تهران","city":"تهران","state":"استان تهران"}}`, 35.6893, 51.3905,
			"خیابان امام خمینی", "تهران، منطقه ۱۱، میدان حر، خیابان امام خمینی"},
		{"Isfahan", `{"osm_type":"way","category":"highway","type":"secondary","lat":"32.65","lon":"51.67","name":"خیابان چهارباغ عباسی","address":{"road":"خیابان چهارباغ عباسی","suburb":"منطقه ۳ شهر اصفهان","city":"اصفهان","state":"استان اصفهان"}}`, 32.6505, 51.6702,
			"خیابان چهارباغ عباسی", "اصفهان، منطقه ۳، خیابان چهارباغ عباسی"},
		{"village street", `{"osm_type":"way","category":"highway","type":"residential","lat":"33.5627","lon":"51.6036","name":"","address":{"road":"کوچه بالا","village":"ابیانه","county":"شهرستان نطنز","state":"استان اصفهان"}}`, 33.5628, 51.6035,
			"کوچه بالا", "استان اصفهان، ابیانه، کوچه بالا"},
		{"village without a street", `{"osm_type":"way","category":"landuse","type":"farmland","lat":"33.56","lon":"51.61","name":"","address":{"village":"ابیانه","county":"شهرستان نطنز","state":"استان اصفهان"}}`, 33.561, 51.611,
			"ابیانه", "استان اصفهان"},
	} {
		t.Run(c.name, func(t *testing.T) {
			var n nominatimPlace
			if err := json.Unmarshal([]byte(c.place), &n); err != nil {
				t.Fatal(err)
			}
			r, ok := n.reverse(c.lat, c.lng)
			if !ok || r.Label != c.label || r.Address != c.address {
				t.Fatalf("got %q, %q, %v", r.Label, r.Address, ok)
			}
		})
	}
}

func TestSearchAddresses(t *testing.T) {
	for _, c := range []struct{ name, props, label, address string }{
		{"place with street and plaque", `"osm_type":"N","osm_key":"historic","osm_value":"castle","type":"house","name":"ارگ كريم خان","street":"خیابان زند","housenumber":"12","postcode":"7134835111",` + shiraz8,
			"ارگ کریم خان", "شیراز، منطقه ۸، خیابان زند، پلاک ۱۲"},
		{"house", `"osm_type":"N","osm_key":"place","osm_value":"house","type":"house","street":"خیابان زند","housenumber":"12",` + shiraz8,
			"خیابان زند ۱۲", "شیراز، منطقه ۸"},
		{"phone number is no plaque", `"osm_type":"N","osm_key":"place","osm_value":"house","type":"house","street":"خیابان زند","housenumber":"09171234567",` + shiraz8,
			"خیابان زند", "شیراز، منطقه ۸"},
		{"street", imam, "خیابان امام خمینی", "تهران، منطقه ۱۱، میدان حر"},
		{"city", `"osm_type":"R","osm_key":"place","osm_value":"city","type":"city","name":"اصفهان","county":"شهرستان اصفهان","state":"استان اصفهان","countrycode":"IR"`,
			"اصفهان", "استان اصفهان"},
		{"Latin Tehran", `"osm_type":"R","osm_key":"place","osm_value":"city","type":"city","name":"Tehran","state":"استان تهران","countrycode":"IR"`,
			"تهران", "استان تهران"},
	} {
		t.Run("photon "+c.name, func(t *testing.T) {
			r, ok := photonToResult(photonFixture(t, ph(c.props, 51.4, 35.7))[0])
			if !ok || r.Label != c.label || r.Address != c.address {
				t.Fatalf("got %q, %q", r.Label, r.Address)
			}
		})
	}
	for _, c := range []struct{ name, place, label, address string }{
		{"place", `{"lat":"29.6158","lon":"52.5447","name":"ارگ كريم خان","address":{"historic":"ارگ کریم خان","road":"خیابان زند","suburb":"منطقه ۸ شهر شیراز","city":"شیراز","state":"استان فارس","postcode":"7134835111"}}`,
			"ارگ کریم خان", "شیراز، منطقه ۸، خیابان زند"},
		{"street", `{"lat":"29.615","lon":"52.54","name":"","address":{"road":"خیابان زند","suburb":"منطقه ۸ شهر شیراز","city":"شیراز","state":"استان فارس"}}`,
			"خیابان زند", "شیراز، منطقه ۸"},
		{"village", `{"lat":"33.5627","lon":"51.6036","name":"","address":{"road":"کوچه بالا","village":"ابیانه","state":"استان اصفهان"}}`,
			"کوچه بالا", "استان اصفهان، ابیانه"},
	} {
		t.Run("nominatim "+c.name, func(t *testing.T) {
			var n nominatimPlace
			if err := json.Unmarshal([]byte(c.place), &n); err != nil {
				t.Fatal(err)
			}
			r, ok := n.result()
			if !ok || r.Label != c.label || r.Address != c.address {
				t.Fatalf("got %q, %q", r.Label, r.Address)
			}
		})
	}
}

func TestAddressParts(t *testing.T) {
	for _, c := range [][2]string{
		{" Tehran ", "تهران"},
		{"منطقه ۱۱ شهر تهران", "منطقه ۱۱"},
		{"منطقه 3 شهر اصفهان", "منطقه ۳"},
		{"كوچه ياس", "کوچه یاس"},
		{"خیابان ۱۶ آذر", "خیابان ۱۶ آذر"},
		{"1481813111", ""},
		{"۰۹۱۲۳۴۵۶۷۸۹", ""},
		{"shop@example.com", ""},
		{"منزل آقای احمدی", ""},
	} {
		if got := part(c[0]); got != c[1] {
			t.Errorf("part(%q) = %q, want %q", c[0], got, c[1])
		}
	}
	for _, c := range [][2]string{
		{"12", "۱۲"}, {"۱۲", "۱۲"}, {"١٢", "۱۲"}, {" 7 ", "۷"}, {"12-3", "۱۲-۳"}, {"1234-123", "۱۲۳۴-۱۲۳"},
		{"12345", ""}, {"12-1234", ""}, {"12/3", ""}, {"12A", ""}, {"پلاک 5", ""}, {"", ""},
	} {
		if got := houseNumber(c[0]); got != c[1] {
			t.Errorf("houseNumber(%q) = %q, want %q", c[0], got, c[1])
		}
	}
}

func TestReversePhotonParamsAndCacheKey(t *testing.T) {
	setup(t)
	var (
		mu      sync.Mutex
		queries []url.Values
	)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		queries = append(queries, r.URL.Query())
		mu.Unlock()
		_, _ = io.WriteString(w, `{"features":[`+ph(golestan, 51.4012, 35.7004)+`]}`)
	}))
	t.Cleanup(srv.Close)
	t.Setenv("MAPS_PHOTON_URL", srv.URL)
	for _, lat := range []float64{35.70001, 35.70002, 35.70002} {
		if r, err := ReverseGeocode(lat, 51.4); err != nil || r.Label != "کوچه گلستان" {
			t.Fatalf("%+v %v", r, err)
		}
	}
	mu.Lock()
	defer mu.Unlock()
	if len(queries) != 2 || queries[0].Get("limit") != "15" || queries[0].Get("radius") != "0.25" {
		t.Fatalf("%v", queries)
	}
}

func TestStreetLabelNumberOnly(t *testing.T) {
	for _, c := range []struct {
		in   addr
		want string
	}{
		{addr{street: "۸", main: "شهیدان خورسند", neighbourhood: "کیان شهر"}, "شهیدان خورسند، ۸"},
		{addr{street: "۸", neighbourhood: "کیان شهر", house: "۱۲"}, "کیان شهر، ۸، پلاک ۱۲"},
		{addr{street: "۸"}, "۸"},
		{addr{street: "کوچه ۸", main: "شهیدان خورسند"}, "کوچه ۸"},
	} {
		if got := c.in.streetLabel(); got != c.want {
			t.Errorf("%+v: got %q, want %q", c.in, got, c.want)
		}
	}
}

func TestNamesThatAreNotPlaces(t *testing.T) {
	if got := streetPart("خروجی به علامه جعفری"); got != "" {
		t.Errorf("slip road kept as a street: %q", got)
	}
	if got := streetPart("خیابان ورودی"); got != "خیابان ورودی" {
		t.Errorf("street lost: %q", got)
	}
	if got := cityPart("بخش رودبار قصران"); got != "" {
		t.Errorf("rural division kept as a city: %q", got)
	}
}
