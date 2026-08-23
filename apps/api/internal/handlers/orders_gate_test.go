package handlers

import "testing"

func TestCanAcceptOrders(t *testing.T) {
	if !canAcceptOrders("approved") {
		t.Error(`"approved" should be able to accept`)
	}
	for _, no := range []string{"pending", "rejected", "needs_in_person_review", "", "anything"} {
		if canAcceptOrders(no) {
			t.Errorf("%q must NOT be able to accept", no)
		}
	}
}
