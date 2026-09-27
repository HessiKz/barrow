package handlers

import "testing"

func TestCanAcceptOrders(t *testing.T) {
	if !canAcceptOrders("courier", "approved") {
		t.Error(`approved courier should be able to accept`)
	}
	for _, no := range []string{"pending", "rejected", "needs_in_person_review", "", "anything"} {
		if canAcceptOrders("courier", no) {
			t.Errorf("courier with %q must NOT be able to accept", no)
		}
		if !canAcceptOrders("admin", no) {
			t.Errorf("admin with %q must be able to accept", no)
		}
	}
}

func TestIsCourierActor(t *testing.T) {
	for role, want := range map[string]bool{"courier": true, "admin": true, "customer": false, "": false} {
		if got := isCourierActor(&Claims{Role: role}); got != want {
			t.Errorf("role %q: got %v want %v", role, got, want)
		}
	}
	if isCourierActor(nil) {
		t.Error("nil claims must not be a courier actor")
	}
}
