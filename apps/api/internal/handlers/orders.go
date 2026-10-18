package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/barrow/api/internal/db"
	"github.com/barrow/api/internal/services/maps"
	"github.com/barrow/api/internal/types"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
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
	RecipientName     string  `json:"recipientName"`
	RecipientPhone    string  `json:"recipientPhone"`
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
	c, ok := requireCourierActor(w, r)
	if !ok {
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
	c, ok := requireCourierActor(w, r)
	if !ok {
		return
	}
	stats, err := db.GetCourierStats(context.Background(), dbPool(), c.Sub)
	if err != nil {
		log.Printf("courier stats: %v", err)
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
	if mode, err := db.GetSetting(context.Background(), dbPool(), "maintenance_mode"); err == nil && mode == "true" {
		writeErr(w, 503, "سامانه موقتاً در حال تعمیر است")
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
	recipientName := strings.TrimSpace(body.RecipientName)
	recipientPhone := normalizeIRMobile(body.RecipientPhone)
	if utf8.RuneCountInString(recipientName) < 2 {
		writeErr(w, 400, "نام گیرنده را وارد کنید")
		return
	}
	if recipientPhone == "" {
		writeErr(w, 400, "شماره موبایل گیرنده معتبر نیست")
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
		RecipientName:     &recipientName,
		RecipientPhone:    &recipientPhone,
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
	c, ok := requireCourierActor(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	profile, err := courierProfileFor(ctx, c)
	if err != nil {
		writeErr(w, http.StatusForbidden, "courier profile required")
		return
	}
	prefs, err := db.GetCourierPreferences(ctx, dbPool(), c.Sub)
	if err != nil {
		writeErr(w, 500, "query failed")
		return
	}
	center, err := radarCenter(ctx, r, c.Sub, prefs)
	if err != nil {
		writeErr(w, 500, "query failed")
		return
	}
	radius := prefs.RadiusM
	if v, perr := strconv.Atoi(r.URL.Query().Get("radius")); perr == nil && v >= minRadarRadiusM && v <= maxRadarRadiusM {
		radius = v
	}
	orders, err := db.ListRadarOrders(ctx, dbPool(), profile.Tier, center, radius, prefs.PrefDest)
	if err != nil {
		log.Printf("list radar orders: %v", err)
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, orders)
}

const (
	minRadarRadiusM = 500
	maxRadarRadiusM = 30000
)

// radarCenter picks where to look for orders: a preferred origin wins,
// then coordinates the app sent, then the courier's last reported position.
func radarCenter(ctx context.Context, r *http.Request, userID string, prefs *db.CourierPreferences) (*db.RadarPlace, error) {
	if prefs.PrefOrigin != nil {
		return prefs.PrefOrigin, nil
	}
	q := r.URL.Query()
	lat, latErr := strconv.ParseFloat(q.Get("lat"), 64)
	lng, lngErr := strconv.ParseFloat(q.Get("lng"), 64)
	if latErr == nil && lngErr == nil && courierLocationValid("", lat, lng) {
		return &db.RadarPlace{Label: "موقعیت فعلی", Lat: lat, Lng: lng}, nil
	}
	return db.CourierPosition(ctx, dbPool(), userID)
}

func AcceptOrder(w http.ResponseWriter, r *http.Request) {
	c, ok := requireCourierActor(w, r)
	if !ok {
		return
	}
	id := chi.URLParam(r, "id")
	ctx := context.Background()
	profile, err := courierProfileFor(ctx, c)
	if err != nil {
		writeErr(w, http.StatusForbidden, "courier profile required")
		return
	}
	if !canAcceptOrders(c.Role, profile.KycStatus) {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "kyc_not_approved", "kycStatus": profile.KycStatus})
		return
	}
	if _, err := db.GetOrder(ctx, dbPool(), id); err != nil {
		writeErr(w, http.StatusNotFound, "order not found")
		return
	}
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
	if !canReadOrder(c, o) {
		writeErr(w, 403, "forbidden")
		return
	}
	attachOrderParties(r.Context(), o, isOrderParticipant(c, o))
	if d, err := db.GetWeightDisputeByOrder(r.Context(), dbPool(), o.ID); err == nil {
		o.Dispute = d
	}
	writeJSON(w, 200, o)
}

func ListOrderMessages(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	id := chi.URLParam(r, "id")
	o, err := db.GetOrder(r.Context(), dbPool(), id)
	if err != nil {
		writeErr(w, 404, "order not found")
		return
	}
	if !isOrderParticipant(c, o) {
		writeErr(w, 403, "forbidden")
		return
	}
	if o.CourierID == nil {
		writeJSON(w, 200, []types.OrderMessage{})
		return
	}
	msgs, err := db.ListOrderMessages(r.Context(), dbPool(), o.ID)
	if err != nil {
		writeErr(w, 500, "query failed")
		return
	}
	for i := range msgs {
		msgs[i].Mine = msgs[i].SenderID == c.Sub
	}
	writeJSON(w, 200, msgs)
}

func PostOrderMessage(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	id := chi.URLParam(r, "id")
	o, err := db.GetOrder(r.Context(), dbPool(), id)
	if err != nil {
		writeErr(w, 404, "order not found")
		return
	}
	if !isOrderParticipant(c, o) {
		writeErr(w, 403, "forbidden")
		return
	}
	if o.CourierID == nil {
		writeErr(w, 409, "سفیر هنوز تعیین نشده")
		return
	}
	if o.Status == "cancelled" {
		writeErr(w, 409, "چت این سفارش بسته است")
		return
	}
	var body struct {
		Message string `json:"message"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "invalid request")
		return
	}
	text := strings.TrimSpace(body.Message)
	if text == "" || utf8.RuneCountInString(text) > 500 {
		writeErr(w, 400, "متن پیام نامعتبر است")
		return
	}
	role := c.Role
	if role != "customer" && role != "courier" && role != "admin" {
		role = "customer"
	}
	if o.CustomerID == c.Sub {
		role = "customer"
	} else if o.CourierID != nil && *o.CourierID == c.Sub {
		role = "courier"
	}
	msg, err := db.AddOrderMessage(r.Context(), dbPool(), o.ID, c.Sub, role, text)
	if err != nil {
		log.Printf("order message: %v", err)
		writeErr(w, 500, "send failed")
		return
	}
	msg.Mine = true
	writeJSON(w, 201, msg)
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
	if !canChangeOrderStatus(c, o, body.Status) {
		writeErr(w, 403, "forbidden")
		return
	}
	if body.Status == "cancelled" {
		reason := orderCancelReason(c, o)
		if err := db.CancelOpenOrder(r.Context(), dbPool(), id, reason); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				writeErr(w, 409, "این سفارش دیگر قابل لغو نیست")
				return
			}
			log.Printf("cancel order: %v", err)
			writeErr(w, 500, "لغو نشد")
			return
		}
		if perr := db.CancelPendingPayments(r.Context(), dbPool(), id); perr != nil {
			log.Printf("cancel pending payments: %v", perr)
		}
		writeJSON(w, 200, map[string]string{"status": "cancelled", "reason": reason})
		return
	}
	if err := db.TransitionOrderStatus(context.Background(), dbPool(), id, o.Status, body.Status); err != nil {
		writeErr(w, 409, "invalid transition")
		return
	}
	if body.Status == "delivered" {
		o.Status = "delivered"
		settleDeliveredOrder(r.Context(), o)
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
	if body.FlaggedWeightKg <= 0 {
		writeErr(w, 400, "وزن واقعی را وارد کنید")
		return
	}
	o, err := db.GetOrder(context.Background(), dbPool(), id)
	if err != nil {
		writeErr(w, 404, "order not found")
		return
	}
	if !canFlagWeightMismatch(c, o) {
		writeErr(w, 403, "فقط سفیر همین سفارش می‌تواند اختلاف وزن را اعلام کند")
		return
	}
	revised, _, err := quotePrice(o.Tier, derefInt(o.WalkingDistanceM), body.FlaggedWeightKg)
	if err != nil {
		writeErr(w, 500, "pricing unavailable")
		return
	}
	d := &types.WeightDispute{
		OrderID:          o.ID,
		OriginalWeightKg: o.DeclaredWeightKg,
		FlaggedWeightKg:  body.FlaggedWeightKg,
		OriginalPrice:    o.QuotedPrice,
		RevisedPrice:     revised,
		FlaggedBy:        c.Sub,
	}
	ctx := context.Background()
	if err := db.CreateDispute(ctx, dbPool(), d); err != nil {
		existing, gerr := db.GetWeightDisputeByOrder(ctx, dbPool(), o.ID)
		if gerr != nil || existing == nil {
			writeErr(w, 409, "برای این سفارش قبلاً اختلاف ثبت شده")
			return
		}
		if o.Status != "weight_dispute_pending" {
			if terr := db.TransitionOrderStatus(ctx, dbPool(), o.ID, o.Status, "weight_dispute_pending"); terr != nil {
				writeErr(w, 409, "برای این سفارش قبلاً اختلاف ثبت شده")
				return
			}
		}
		writeJSON(w, 200, existing)
		return
	}
	if err := db.TransitionOrderStatus(ctx, dbPool(), o.ID, o.Status, "weight_dispute_pending"); err != nil {
		writeErr(w, 409, "در این مرحله نمی‌توان اختلاف وزن اعلام کرد")
		return
	}
	_ = db.CreateNotificationForUser(ctx, dbPool(), "operational", "اختلاف وزن",
		"سفیر وزن واقعی بسته را متفاوت اعلام کرده. قیمت جدید را تأیید یا رد کنید.", c.Sub, o.CustomerID)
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
	decision := normalizeDisputeDecision(body.Decision)
	if decision == "" {
		writeErr(w, 400, "invalid decision")
		return
	}
	o, err := db.GetOrder(context.Background(), dbPool(), id)
	if err != nil {
		writeErr(w, 404, "order not found")
		return
	}
	if !canResolveWeightMismatch(c, o) {
		writeErr(w, 403, "فقط فرستنده می‌تواند قیمت اصلاح‌شده را تأیید یا رد کند")
		return
	}
	if err := db.ApplyCustomerDisputeDecision(context.Background(), dbPool(), o.ID, decision); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeErr(w, 409, "این اختلاف دیگر قابل بررسی نیست")
			return
		}
		log.Printf("resolve dispute: %v", err)
		writeErr(w, 500, "failed")
		return
	}
	writeJSON(w, 200, map[string]string{"decision": decision})
}

func derefInt(v *int) int {
	if v == nil {
		return 0
	}
	return *v
}

func isOrderParticipant(c *Claims, o *types.Order) bool {
	if c == nil || o == nil {
		return false
	}
	if c.Role == "admin" {
		return true
	}
	if o.CustomerID == c.Sub {
		return true
	}
	return o.CourierID != nil && *o.CourierID == c.Sub
}

func canReadOrder(c *Claims, o *types.Order) bool {
	if isOrderParticipant(c, o) {
		return true
	}
	return c != nil && c.Role == "courier" && o.Status == "placed"
}

func canChangeOrderStatus(c *Claims, o *types.Order, next string) bool {
	if c == nil || o == nil {
		return false
	}
	if next == "cancelled" {
		return isOrderParticipant(c, o)
	}
	if o.Status == "weight_dispute_pending" {
		return false
	}
	if c.Role == "admin" {
		return true
	}
	return o.CourierID != nil && *o.CourierID == c.Sub
}

func canFlagWeightMismatch(c *Claims, o *types.Order) bool {
	if !isCourierActor(c) || o == nil {
		return false
	}
	if o.CourierID == nil || *o.CourierID != c.Sub {
		return false
	}
	switch o.Status {
	case "matched", "picked_up", "in_transit":
		return true
	default:
		return false
	}
}

func canResolveWeightMismatch(c *Claims, o *types.Order) bool {
	if c == nil || o == nil || c.Role != "customer" {
		return false
	}
	return o.CustomerID == c.Sub
}

func normalizeDisputeDecision(raw string) string {
	switch strings.TrimSpace(strings.ToLower(raw)) {
	case "accept", "accepted":
		return "accepted"
	case "reject", "rejected":
		return "rejected"
	default:
		return ""
	}
}

func orderCancelReason(c *Claims, o *types.Order) string {
	if o.CourierID != nil && *o.CourierID == c.Sub {
		return "لغو توسط سفیر"
	}
	if o.CustomerID == c.Sub {
		return "لغو توسط فرستنده"
	}
	return "لغو توسط ادمین"
}

var irMobileRE = regexp.MustCompile(`^09\d{9}$`)

func normalizeIRMobile(raw string) string {
	digits := strings.Map(func(r rune) rune {
		switch {
		case r >= '0' && r <= '9':
			return r
		case r >= '۰' && r <= '۹':
			return '0' + (r - '۰')
		default:
			return -1
		}
	}, raw)
	if strings.HasPrefix(digits, "98") && len(digits) == 12 {
		digits = "0" + digits[2:]
	}
	if irMobileRE.MatchString(digits) {
		return digits
	}
	return ""
}

func partyName(fullName *string, fallback string) string {
	if fullName != nil && strings.TrimSpace(*fullName) != "" {
		return strings.TrimSpace(*fullName)
	}
	return fallback
}

func attachOrderParties(ctx context.Context, o *types.Order, revealContacts bool) {
	if o == nil {
		return
	}
	if cust, err := db.GetUserByID(ctx, dbPool(), o.CustomerID); err == nil {
		party := &types.OrderParty{Name: partyName(cust.FullName, "فرستنده")}
		if revealContacts {
			party.Phone = cust.Phone
		}
		selfie := ""
		if p, perr := db.GetCourierProfile(ctx, dbPool(), o.CustomerID); perr == nil {
			selfie = p.SelfiePhotoURL
		}
		if realSelfie(cust.AvatarURL) || realSelfie(selfie) {
			party.Photo = "/api/orders/" + o.ID + "/photo/sender"
		}
		o.Sender = party
	}
	if o.RecipientName != nil || o.RecipientPhone != nil {
		name := "گیرنده"
		if o.RecipientName != nil && strings.TrimSpace(*o.RecipientName) != "" {
			name = strings.TrimSpace(*o.RecipientName)
		}
		party := &types.OrderParty{Name: name}
		if revealContacts && o.RecipientPhone != nil {
			party.Phone = *o.RecipientPhone
		}
		o.Recipient = party
	}
	if o.CourierID == nil {
		return
	}
	cu, err := db.GetUserByID(ctx, dbPool(), *o.CourierID)
	if err != nil {
		return
	}
	info := &types.OrderCourier{Name: partyName(cu.FullName, "سفیر")}
	if revealContacts {
		info.Phone = cu.Phone
	}
	if p, perr := db.GetCourierProfile(ctx, dbPool(), *o.CourierID); perr == nil {
		info.Tier = p.Tier
		info.Rating = p.Rating
		if realSelfie(cu.AvatarURL) || realSelfie(p.SelfiePhotoURL) {
			info.Photo = "/api/orders/" + o.ID + "/photo/courier"
		}
	} else if realSelfie(cu.AvatarURL) {
		info.Photo = "/api/orders/" + o.ID + "/photo/courier"
	}
	o.Courier = info
}

func realSelfie(url string) bool {
	u := strings.TrimSpace(url)
	return u != "" && u != db.DraftPhotoPlaceholder
}

func GetOrderPartyPhoto(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	id := chi.URLParam(r, "id")
	party := chi.URLParam(r, "party")
	o, err := db.GetOrder(r.Context(), dbPool(), id)
	if err != nil {
		writeErr(w, 404, "order not found")
		return
	}
	if !isOrderParticipant(c, o) {
		writeErr(w, 403, "forbidden")
		return
	}
	var userID string
	switch party {
	case "sender":
		userID = o.CustomerID
	case "courier":
		if o.CourierID == nil {
			writeErr(w, 404, "photo not found")
			return
		}
		userID = *o.CourierID
	default:
		writeErr(w, 404, "photo not found")
		return
	}
	u, uerr := db.GetUserByID(r.Context(), dbPool(), userID)
	src := ""
	if uerr == nil {
		src = u.AvatarURL
	}
	if !realSelfie(src) {
		if p, perr := db.GetCourierProfile(r.Context(), dbPool(), userID); perr == nil {
			src = p.SelfiePhotoURL
		}
	}
	if !realSelfie(src) {
		writeErr(w, 404, "photo not found")
		return
	}
	if !serveStoredPhoto(w, r, src) {
		writeErr(w, 404, "photo not found")
	}
}

func serveStoredPhoto(w http.ResponseWriter, r *http.Request, url string) bool {
	local, ok := storedPhotoPath(url)
	if !ok {
		return false
	}
	if _, err := os.Stat(local); err != nil {
		return false
	}
	writeMediaFile(w, r, local)
	return true
}

func storedPhotoPath(url string) (string, bool) {
	u := strings.TrimSpace(url)
	if u == "" || strings.HasPrefix(u, "http://") || strings.HasPrefix(u, "https://") {
		return "", false
	}
	base := os.Getenv("UPLOAD_DIR")
	if base == "" {
		base = filepath.Join("/root/papeyk/apps/api/data", "uploads")
	}
	switch {
	case strings.HasPrefix(u, "/api/courier/media/"):
		rel, ok := safeRel(strings.TrimPrefix(u, "/api/courier/media/"))
		if !ok {
			return "", false
		}
		return filepath.Join(base, "kyc-documents", rel), true
	case strings.HasPrefix(u, "/api/users/media/"):
		rel, ok := safeRel(strings.TrimPrefix(u, "/api/users/media/"))
		if !ok {
			return "", false
		}
		return filepath.Join(base, "avatars", rel), true
	}
	if strings.Contains(u, string(filepath.Separator)) && !strings.Contains(u, "..") {
		return u, true
	}
	return "", false
}

func safeRel(raw string) (string, bool) {
	rel := filepath.Clean(raw)
	if rel == "." || strings.HasPrefix(rel, "..") || strings.Contains(rel, "..") {
		return "", false
	}
	return rel, true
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
	method := strings.ToLower(strings.TrimSpace(body.PaymentMethod))
	if method == "wallet" {
		writeErr(w, 400, "پرداخت با کیف پول فعلاً غیرفعال است")
		return
	}
	if method != "cash" {
		writeErr(w, 400, "روش پرداخت نامعتبر است")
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
	if !canPayOrderWithWallet(o.Status, o.PaymentStatus, o.PaidBy) {
		writeErr(w, 409, "پرداخت پس از قبول سفیر انجام می‌شود")
		return
	}
	if method == "cash" {
		if err := db.SetCashPayment(ctx, dbPool(), id, c.Sub); err != nil {
			writeErr(w, 409, "ثبت پرداخت نقدی ممکن نیست")
			return
		}
		writeJSON(w, 200, map[string]string{"paymentMethod": "cash", "paidBy": "sender"})
		return
	}
	if err := db.PayOrderFromWallet(ctx, dbPool(), o); err != nil {
		if errors.Is(err, db.ErrInsufficientWallet) {
			writeErr(w, 409, "موجودی کیف پول کافی نیست")
			return
		}
		writeErr(w, 409, "پرداخت از کیف پول ممکن نیست")
		return
	}
	writeJSON(w, 200, map[string]string{"paymentMethod": "wallet", "paidBy": "sender", "paymentStatus": "paid"})
}
