package handlers

import (
	"testing"

	"github.com/barrow/api/internal/db"
	"github.com/barrow/api/internal/types"
)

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

func TestRandomOrderNumber(t *testing.T) {
	for i := 0; i < 20; i++ {
		n := db.RandomOrderNumber()
		if len(n) != 8 {
			t.Fatalf("order number %q is not 8 digits", n)
		}
		if n[0] == '0' {
			t.Fatalf("order number %q has a leading zero", n)
		}
		for _, c := range n {
			if c < '0' || c > '9' {
				t.Fatalf("order number %q is not numeric", n)
			}
		}
	}
}

func TestOrderAccess(t *testing.T) {
	courierID := "c1"
	o := &types.Order{CustomerID: "u1", CourierID: &courierID, Status: "matched"}
	if !isOrderParticipant(&Claims{Sub: "u1", Role: "customer"}, o) {
		t.Error("customer should be a participant")
	}
	if !isOrderParticipant(&Claims{Sub: "c1", Role: "courier"}, o) {
		t.Error("assigned courier should be a participant")
	}
	if isOrderParticipant(&Claims{Sub: "c2", Role: "courier"}, o) {
		t.Error("other courier must not be a participant")
	}
	placed := &types.Order{CustomerID: "u1", Status: "placed"}
	if !canReadOrder(&Claims{Sub: "c2", Role: "courier"}, placed) {
		t.Error("courier may read an unassigned placed order")
	}
	if canReadOrder(&Claims{Sub: "c2", Role: "courier"}, o) {
		t.Error("unassigned courier must not read a matched order")
	}
}

func TestCancelAccess(t *testing.T) {
	courierID := "c1"
	matched := &types.Order{CustomerID: "u1", CourierID: &courierID, Status: "matched"}
	placed := &types.Order{CustomerID: "u1", Status: "placed"}
	senderAsCourier := &Claims{Sub: "u1", Role: "courier"}
	if !canChangeOrderStatus(senderAsCourier, placed, "cancelled") {
		t.Error("sender must cancel their own order even with courier role")
	}
	if canChangeOrderStatus(&Claims{Sub: "c2", Role: "courier"}, placed, "cancelled") {
		t.Error("unassigned courier must not cancel a placed order")
	}
	if !canChangeOrderStatus(&Claims{Sub: "c1", Role: "courier"}, matched, "cancelled") {
		t.Error("assigned courier must cancel")
	}
	if !canChangeOrderStatus(&Claims{Sub: "u1", Role: "customer"}, matched, "cancelled") {
		t.Error("sender must cancel after match")
	}
	if canChangeOrderStatus(&Claims{Sub: "u1", Role: "customer"}, matched, "picked_up") {
		t.Error("sender must not advance status")
	}
	disputed := &types.Order{CustomerID: "u1", CourierID: &courierID, Status: "weight_dispute_pending"}
	if canChangeOrderStatus(&Claims{Sub: "c1", Role: "courier"}, disputed, "in_transit") {
		t.Error("courier must wait for the sender while weight is disputed")
	}
	if !canChangeOrderStatus(&Claims{Sub: "c1", Role: "courier"}, disputed, "cancelled") {
		t.Error("either party may still cancel during a weight dispute")
	}
	if got := orderCancelReason(&Claims{Sub: "c1", Role: "courier"}, matched); got != "لغو توسط سفیر" {
		t.Fatalf("got %q", got)
	}
	if got := orderCancelReason(&Claims{Sub: "u1", Role: "customer"}, matched); got != "لغو توسط فرستنده" {
		t.Fatalf("got %q", got)
	}
}

func TestNormalizeIRMobile(t *testing.T) {
	if got := normalizeIRMobile("۰۹۱۲۳۴۵۶۷۸۹"); got != "09123456789" {
		t.Fatalf("got %q", got)
	}
	if got := normalizeIRMobile("989123456789"); got != "09123456789" {
		t.Fatalf("got %q", got)
	}
	if got := normalizeIRMobile("123"); got != "" {
		t.Fatalf("invalid should be empty, got %q", got)
	}
}

func TestWeightMismatchIsBetweenParties(t *testing.T) {
	courierID := "c1"
	o := &types.Order{CustomerID: "u1", CourierID: &courierID, Status: "picked_up"}
	if !canFlagWeightMismatch(&Claims{Sub: "c1", Role: "courier"}, o) {
		t.Error("assigned courier must flag a weight mismatch")
	}
	inTransit := *o
	inTransit.Status = "in_transit"
	if !canFlagWeightMismatch(&Claims{Sub: "c1", Role: "courier"}, &inTransit) {
		t.Error("assigned courier must flag after pickup / in transit")
	}
	matched := *o
	matched.Status = "matched"
	if !canFlagWeightMismatch(&Claims{Sub: "c1", Role: "courier"}, &matched) {
		t.Error("assigned courier must flag before pickup")
	}
	if canFlagWeightMismatch(&Claims{Sub: "u1", Role: "customer"}, o) {
		t.Error("sender must not flag; the courier reports the mismatch")
	}
	if canFlagWeightMismatch(&Claims{Sub: "admin", Role: "admin"}, o) {
		t.Error("admins monitor mismatches, they must not flag them")
	}
	adminID := "admin-user"
	ownTrip := &types.Order{CustomerID: "u1", CourierID: &adminID, Status: "picked_up"}
	if !canFlagWeightMismatch(&Claims{Sub: "admin-user", Role: "admin"}, ownTrip) {
		t.Error("assigned admin on the trip must flag a weight mismatch")
	}
	if !canResolveWeightMismatch(&Claims{Sub: "u1", Role: "customer"}, o) {
		t.Error("sender must accept or reject the new price")
	}
	if canResolveWeightMismatch(&Claims{Sub: "c1", Role: "courier"}, o) {
		t.Error("courier must not decide the mismatch for the sender")
	}
	if canResolveWeightMismatch(&Claims{Sub: "admin", Role: "admin"}, o) {
		t.Error("admins must not settle the mismatch")
	}
}

func TestNormalizeDisputeDecision(t *testing.T) {
	if got := normalizeDisputeDecision("accept"); got != "accepted" {
		t.Fatalf("got %q", got)
	}
	if got := normalizeDisputeDecision("accepted"); got != "accepted" {
		t.Fatalf("got %q", got)
	}
	if got := normalizeDisputeDecision("reject"); got != "rejected" {
		t.Fatalf("got %q", got)
	}
	if got := normalizeDisputeDecision("nope"); got != "" {
		t.Fatalf("invalid must be empty, got %q", got)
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
