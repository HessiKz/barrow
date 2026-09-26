package handlers

import (
	"context"
	"encoding/json"
	"log"
	"net/http"

	"github.com/barrow/api/internal/db"
	"github.com/barrow/api/internal/services/maps"
	"github.com/barrow/api/internal/types"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func dbPool() *pgxpool.Pool { return db.Pool }

type orderCreateBody struct {
	Tier              string  `json:"tier"`
	OriginAddress     string  `json:"originAddress"`
	OriginLat         float64 `json:"originLat"`
	OriginLng         float64 `json:"originLng"`
	DestAddress       string  `json:"destAddress"`
	DestLat           float64 `json:"destLat"`
	DestLng           float64 `json:"destLng"`
	ParcelDescription string  `json:"parcelDescription"`
	DeclaredWeightKg  float64 `json:"declaredWeightKg"`
	PaymentMethod     string  `json:"paymentMethod"`
	PaidBy            string  `json:"paidBy"`
}

func quotePrice(tier string, distanceM int, weightKg float64) (int, string, error) {
	ctx := context.Background()
	rule, err := db.GetActivePricing(ctx, dbPool(), tier)
	if err != nil {
		return 0, "", err
	}
	km := float64(distanceM) / 1000.0
	price := rule.BaseFee + int(km*float64(rule.PerKmRate))
	if rule.MinFee != nil && price < *rule.MinFee {
		price = *rule.MinFee
	}
	if rule.WeightSurchargeThreshold != nil && rule.WeightSurchargePerKg != nil {
		if weightKg > *rule.WeightSurchargeThreshold {
			extra := int((weightKg - *rule.WeightSurchargeThreshold) * float64(*rule.WeightSurchargePerKg))
			price += extra
		}
	}
	return roundToman(price), rule.ID, nil
}

func ListCourierOrders(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	if c.Role != "courier" {
		writeErr(w, 403, "only couriers")
		return
	}
	orders, err := db.ListCourierOrders(context.Background(), dbPool(), c.Sub)
	if err != nil {
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, orders)
}

func GetCourierStats(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	if c.Role != "courier" {
		writeErr(w, 403, "only couriers")
		return
	}
	stats, err := db.GetCourierStats(context.Background(), dbPool(), c.Sub)
	if err != nil {
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, stats)
}

func CreateOrder(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	var body orderCreateBody
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "invalid request")
		return
	}
	if body.Tier == "" || body.OriginAddress == "" || body.DestAddress == "" {
		writeErr(w, 400, "missing required fields")
		return
	}

	route, err := maps.GetWalkingRoute(body.OriginLat, body.OriginLng, body.DestLat, body.DestLng)
	if err != nil {
		writeErr(w, 502, "route calculation failed")
		return
	}

	price, ruleID, err := quotePrice(body.Tier, route.DistanceMeters, body.DeclaredWeightKg)
	if err != nil {
		writeErr(w, 500, "pricing unavailable")
		return
	}

	o := &types.Order{
		CustomerID:        c.Sub,
		Tier:              body.Tier,
		OriginAddress:     body.OriginAddress,
		OriginLat:         body.OriginLat,
		OriginLng:         body.OriginLng,
		DestAddress:       body.DestAddress,
		DestLat:           body.DestLat,
		DestLng:           body.DestLng,
		WalkingDistanceM:  &route.DistanceMeters,
		ParcelDescription: body.ParcelDescription,
		DeclaredWeightKg:  body.DeclaredWeightKg,
		QuotedPrice:       price,
		PricingRuleID:     ruleID,
		PaymentMethod:     normalizeCreatePaymentMethod(body.PaymentMethod),
		PaidBy:            normalizePaidBy(body.PaidBy),
		PaymentStatus:     "pending",
	}
	if o.PaidBy == "recipient" {
		cash := "cash"
		o.PaymentMethod = &cash
	}

	if err := db.CreateOrder(context.Background(), dbPool(), o); err != nil {
		log.Printf("create order error: %v", err)
		writeErr(w, 500, "failed to create order")
		return
	}
	writeJSON(w, 201, o)
}

func ListAvailableOrders(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	if c.Role != "courier" {
		writeErr(w, http.StatusForbidden, "only couriers can view available orders")
		return
	}
	ctx := context.Background()
	profile, err := db.GetCourierProfile(ctx, dbPool(), c.Sub)
	if err != nil {
		writeErr(w, http.StatusForbidden, "courier profile required")
		return
	}
	orders, err := db.ListAvailableOrders(ctx, dbPool(), profile.Tier)
	if err != nil {
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, orders)
}

// canAcceptOrders enforces the product rule: only KYC-approved couriers take trips.
func canAcceptOrders(kycStatus string) bool {
	return kycStatus == "approved"
}

func AcceptOrder(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	if c.Role != "courier" {
		writeErr(w, 403, "only couriers can accept")
		return
	}
	id := chi.URLParam(r, "id")
	ctx := context.Background()
	profile, err := db.GetCourierProfile(ctx, dbPool(), c.Sub)
	if err != nil {
		writeErr(w, http.StatusForbidden, "courier profile required")
		return
	}
	if !canAcceptOrders(profile.KycStatus) {
		writeErr(w, http.StatusForbidden, "kyc_not_approved")
		return
	}
	if _, err := db.GetOrder(ctx, dbPool(), id); err != nil {
		writeErr(w, http.StatusNotFound, "order not found")
		return
	}
	// Prefer matching tier at list-time; do not hard-block accept on mismatch
	// (thin courier pool + wrong vehicle selection made the panel look empty).
	_ = profile.Tier
	busy, err := db.CourierHasActiveOrder(ctx, dbPool(), c.Sub)
	if err != nil {
		writeErr(w, 500, "query failed")
		return
	}
	if busy {
		writeErr(w, http.StatusConflict, "courier has active order")
		return
	}
	if err := db.AcceptOrder(ctx, dbPool(), id, c.Sub); err != nil {
		// Re-check: either taken by someone else, or a race created an active order.
		busyNow, _ := db.CourierHasActiveOrder(ctx, dbPool(), c.Sub)
		if busyNow {
			writeErr(w, http.StatusConflict, "courier has active order")
			return
		}
		writeErr(w, 409, "could not accept")
		return
	}
	writeJSON(w, 200, map[string]string{"status": "matched"})
}

func ListOrders(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	ctx := context.Background()
	orders, err := db.ListCustomerOrders(ctx, dbPool(), c.Sub)
	if err != nil {
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, orders)
}

func GetOrder(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	id := chi.URLParam(r, "id")
	o, err := db.GetOrder(context.Background(), dbPool(), id)
	if err != nil {
		writeErr(w, 404, "order not found")
		return
	}
	if o.CustomerID != c.Sub && c.Role != "admin" && c.Role != "courier" {
		writeErr(w, 403, "forbidden")
		return
	}
	writeJSON(w, 200, o)
}

func UpdateOrderStatus(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	id := chi.URLParam(r, "id")
	var body struct {
		Status string `json:"status"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "invalid request")
		return
	}
	o, err := db.GetOrder(context.Background(), dbPool(), id)
	if err != nil {
		writeErr(w, 404, "order not found")
		return
	}
	// customer can only cancel
	if c.Role == "customer" && body.Status != "cancelled" {
		writeErr(w, 403, "only cancellation allowed")
		return
	}
	if c.Role == "courier" {
		if o.CourierID == nil || *o.CourierID != c.Sub {
			writeErr(w, 403, "order is not assigned to this courier")
			return
		}
	} else if o.CustomerID != c.Sub && c.Role != "admin" {
		writeErr(w, 403, "forbidden")
		return
	}
	if err := db.TransitionOrderStatus(context.Background(), dbPool(), id, o.Status, body.Status); err != nil {
		writeErr(w, 409, "invalid transition")
		return
	}
	writeJSON(w, 200, map[string]string{"status": body.Status})
}

func GetPricing(w http.ResponseWriter, r *http.Request) {
	tier := r.URL.Query().Get("tier")
	if tier == "" {
		writeErr(w, 400, "tier required")
		return
	}
	rule, err := db.GetActivePricing(context.Background(), dbPool(), tier)
	if err != nil {
		writeErr(w, 404, "no pricing")
		return
	}
	writeJSON(w, 200, rule)
}

func CreateDispute(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	id := chi.URLParam(r, "id")
	var body struct {
		FlaggedWeightKg float64 `json:"flaggedWeightKg"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "invalid request")
		return
	}
	o, err := db.GetOrder(context.Background(), dbPool(), id)
	if err != nil {
		writeErr(w, 404, "order not found")
		return
	}
	if o.CustomerID != c.Sub {
		writeErr(w, 403, "forbidden")
		return
	}
	revised, _, _ := quotePrice(o.Tier, derefInt(o.WalkingDistanceM), body.FlaggedWeightKg)
	d := &types.WeightDispute{
		OrderID:          id,
		OriginalWeightKg: o.DeclaredWeightKg,
		FlaggedWeightKg:  body.FlaggedWeightKg,
		OriginalPrice:    o.QuotedPrice,
		RevisedPrice:     revised,
		FlaggedBy:        c.Sub,
	}
	if err := db.CreateDispute(context.Background(), dbPool(), d); err != nil {
		writeErr(w, 500, "failed to create dispute")
		return
	}
	writeJSON(w, 201, d)
}

func ResolveDispute(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	id := chi.URLParam(r, "id")
	var body struct {
		Decision string `json:"decision"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "invalid request")
		return
	}
	o, err := db.GetOrder(context.Background(), dbPool(), id)
	if err != nil {
		writeErr(w, 404, "order not found")
		return
	}
	if o.CustomerID != c.Sub {
		writeErr(w, 403, "forbidden")
		return
	}
	if err := db.ResolveDispute(context.Background(), dbPool(), id, body.Decision); err != nil {
		writeErr(w, 500, "failed")
		return
	}
	writeJSON(w, 200, map[string]string{"decision": body.Decision})
}

func derefInt(v *int) int {
	if v == nil {
		return 0
	}
	return *v
}

func ChooseOrderPayment(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	id := chi.URLParam(r, "id")
	var body struct {
		PaymentMethod string `json:"paymentMethod"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "invalid request")
		return
	}
	if body.PaymentMethod != "cash" {
		writeErr(w, 400, "فقط پرداخت نقدی از اینجا ثبت می‌شود")
		return
	}
	ctx := context.Background()
	o, err := db.GetOrder(ctx, dbPool(), id)
	if err != nil {
		writeErr(w, 404, "order not found")
		return
	}
	if o.CustomerID != c.Sub {
		writeErr(w, 403, "forbidden")
		return
	}
	if o.PaymentStatus == "paid" {
		writeErr(w, 409, "این سفارش قبلاً پرداخت شده")
		return
	}
	switch o.Status {
	case "matched", "picked_up", "weight_dispute_pending", "in_transit":
	default:
		writeErr(w, 409, "پرداخت پس از قبول سفیر انجام می‌شود")
		return
	}
	if normalizePaidBy(o.PaidBy) != "sender" {
		writeErr(w, 409, "گیرنده هزینه را نقدی می‌دهد")
		return
	}
	if err := db.SetCashPayment(ctx, dbPool(), id, c.Sub); err != nil {
		writeErr(w, 409, "ثبت پرداخت نقدی ممکن نیست")
		return
	}
	writeJSON(w, 200, map[string]string{"paymentMethod": "cash", "paidBy": "sender"})
}
