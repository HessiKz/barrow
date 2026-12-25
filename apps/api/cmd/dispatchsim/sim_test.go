package main

import (
	"reflect"
	"testing"
)

func TestInvariants(t *testing.T) {
	sc := scenarios[2] // rush
	for _, p := range append(append([]policy(nil), policies...), variants...) {
		a := run(sc, p, 7)
		if a.conflicts != 0 {
			t.Errorf("%s: %d conflicts", p.name, a.conflicts)
		}
		if a.orders != a.unmatched+a.unfinished+len(a.wait) || a.orders != len(build(sc, 7).orders) {
			t.Errorf("%s: orders lost: %d = %d + %d + %d", p.name, a.orders, a.unmatched, a.unfinished, len(a.wait))
		}
		if b := run(sc, p, 7); !reflect.DeepEqual(a, b) {
			t.Errorf("%s: same seed, different result", p.name)
		}
	}
}

// No courier ever has two orders, checked after every event.
func TestOneOrderPerCourier(t *testing.T) {
	for _, p := range policies {
		checked := 0
		check := func(s *sim) {
			seen := map[int]bool{}
			for _, o := range s.orders {
				if o.courier >= 0 && o.deliveredAt == 0 {
					if seen[o.courier] || s.cs[o.courier].pending != nil {
						t.Fatalf("%s: courier %d holds two", p.name, o.courier)
					}
					seen[o.courier] = true
				}
			}
			checked++
		}
		runChecked(scenarios[3], p, 3, check)
		if checked == 0 {
			t.Fatal("nothing checked")
		}
	}
}
