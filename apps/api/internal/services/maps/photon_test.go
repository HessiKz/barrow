package maps

import "testing"

func TestPhotonToResult(t *testing.T) {
	var f photonFeature
	f.Properties.Name = "میدان آزادی"
	f.Properties.District = "منطقه ۹"
	f.Properties.City = "تهران"
	f.Geometry.Coordinates = []float64{51.3375, 35.6997}

	r, ok := photonToResult(f)
	if !ok {
		t.Fatal("expected result")
	}
	if r.Lat != 35.6997 || r.Lng != 51.3375 {
		t.Fatalf("coordinates swapped: %+v", r)
	}
	if r.Label != "میدان آزادی" || r.Address != "منطقه ۹، تهران" {
		t.Fatalf("unexpected label/address: %+v", r)
	}

	var empty photonFeature
	empty.Geometry.Coordinates = []float64{51, 35}
	if _, ok := photonToResult(empty); ok {
		t.Fatal("feature without any name must be skipped")
	}
}
