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
	"github.com/barrow/api/internal/services/storage"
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
	ExpectedPrice     *int    `json:"expectedPrice"`
	RequestID         string  `json:"requestId"`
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

// routeFn is the walking route between two points; tests replace it.
var routeFn = func(oLat, oLng, dLat, dLng float64) (meters, seconds int, err error) {
	route, err := maps.GetWalkingRoute(oLat, oLng, dLat, dLng)
	if err != nil {
		return 0, 0, err
	}
	return route.DistanceMeters, route.DurationSec, nil
}

func validCoordinate(lat, lng float64) bool {
	return (lat != 0 || lng != 0) && courierLocationValid("", lat, lng)
}

func ListCourierOrders(w http.ResponseWriter, r *http.Request) {
	c, ok := requireCourierActor(w, r)
	if !ok {
		return
	}
	orders, err := db.ListCourierOrders(r.Context(), dbPool(), c.Sub)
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
	stats, err := db.GetCourierStats(r.Context(), dbPool(), c.Sub)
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
	// A resend is answered before anything that may have changed since.
	if body.RequestID != "" {
		if !requestIDRE.MatchString(body.RequestID) {
			writeJSON(w, 400, map[string]string{"error": "شناسهٔ درخواست نامعتبر است", "field": "requestId"})
			return
		}
		if writeExistingOrder(w, r, c.Sub, body.RequestID) {
			return
		}
	}
	body.OriginAddress = strings.TrimSpace(body.OriginAddress)
	body.DestAddress = strings.TrimSpace(body.DestAddress)
	body.ParcelDescription = strings.TrimSpace(body.ParcelDescription)
	if body.Tier == "" || body.OriginAddress == "" || body.DestAddress == "" {
		writeErr(w, 400, "missing required fields")
		return
	}
	if !validTier(body.Tier) {
		writeErr(w, 400, "نوع سفیر نامعتبر است")
		return
	}
	if !validCoordinate(body.OriginLat, body.OriginLng) || !validCoordinate(body.DestLat, body.DestLng) {
		writeErr(w, 400, "مبدأ یا مقصد نامعتبر است")
		return
	}
	if body.DeclaredWeightKg < 0 || body.DeclaredWeightKg > 2000 {
		writeErr(w, 400, "وزن بسته نامعتبر است")
		return
	}
	if utf8.RuneCountInString(body.OriginAddress) > 500 || utf8.RuneCountInString(body.DestAddress) > 500 ||
		utf8.RuneCountInString(body.ParcelDescription) > 500 || utf8.RuneCountInString(body.RecipientName) > 100 {
		writeErr(w, 400, "متن واردشده بیش از حد طولانی است")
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

	distance, duration, err := routeFn(body.OriginLat, body.OriginLng, body.DestLat, body.DestLng)
	if err != nil {
		writeErr(w, 502, "محاسبه مسیر ناموفق بود")
		return
	}
	if maxKm := settingNumber(r.Context(), "max_order_distance_km", 0); maxKm > 0 && distance > maxKm*1000 {
		writeJSON(w, 400, map[string]any{
			"error":         "فاصله مبدأ تا مقصد بیشتر از حد مجاز " + faDigits(maxKm) + " کیلومتر است",
			"code":          "distance_too_far",
			"maxDistanceKm": maxKm,
		})
		return
	}

	price, ruleID, err := quotePrice(body.Tier, distance, body.DeclaredWeightKg)
	if err != nil {
		writeErr(w, 500, "pricing unavailable")
		return
	}

	if body.ExpectedPrice != nil && *body.ExpectedPrice != price {
		writeJSON(w, 409, map[string]any{
			"error": "قیمت تغییر کرده است. قیمت تازه را ببینید و دوباره تأیید کنید",
			"code":  "price_changed",
			"price": price,
		})
		return
	}

	o := &types.Order{
		RequestID:          body.RequestID,
		CustomerID:         c.Sub,
		Tier:               body.Tier,
		OriginAddress:      body.OriginAddress,
		OriginLat:          body.OriginLat,
		OriginLng:          body.OriginLng,
		DestAddress:        body.DestAddress,
		DestLat:            body.DestLat,
		DestLng:            body.DestLng,
		WalkingDistanceM:   &distance,
		WalkingDurationSec: positive(duration),
		ParcelDescription:  body.ParcelDescription,
		DeclaredWeightKg:   body.DeclaredWeightKg,
		QuotedPrice:        price,
		PricingRuleID:      ruleID,
		PaymentMethod:      normalizeCreatePaymentMethod(body.PaymentMethod),
		PaidBy:             normalizePaidBy(body.PaidBy),
		PaymentStatus:      "pending",
		RecipientName:      &recipientName,
		RecipientPhone:     &recipientPhone,
	}
	if o.PaidBy == "recipient" {
		cash := "cash"
		o.PaymentMethod = &cash
	}

	if err := db.CreateOrder(context.Background(), dbPool(), o); err != nil {
		// Two sends of one attempt arrived together.
		if errors.Is(err, db.ErrRequestUsed) && writeExistingOrder(w, r, c.Sub, body.RequestID) {
			return
		}
		log.Printf("create order error: %v", err)
		writeErr(w, 500, "failed to create order")
		return
	}
	o.AmountDue = db.AmountDue(o)
	addSearchDeadlines(r.Context(), o)
	KickDispatch()
	writeJSON(w, 201, o)
}

var requestIDRE = regexp.MustCompile(`^[A-Za-z0-9_-]{8,64}$`)

// writeExistingOrder answers a resent attempt with the order it made.
func writeExistingOrder(w http.ResponseWriter, r *http.Request, customerID, requestID string) bool {
	o, err := db.OrderByRequest(r.Context(), dbPool(), customerID, requestID)
	if errors.Is(err, pgx.ErrNoRows) {
		return false
	}
	if err != nil {
		log.Printf("order by request: %v", err)
		writeErr(w, 500, "failed to create order")
		return true
	}
	addSearchDeadlines(r.Context(), o)
	writeJSON(w, 200, o)
	return true
}

// addSearchDeadlines tells the sender when an unmatched order will be cancelled,
// from the same setting and condition the sweeper uses.
func addSearchDeadlines(ctx context.Context, orders ...*types.Order) {
	addDispatch(ctx, orders...)
	wait := settingNumber(ctx, "max_courier_wait_min", 30)
	var ids []string
	for _, o := range orders {
		if o.Status == "placed" {
			ids = append(ids, o.ID)
		}
	}
	if wait == 0 || len(ids) == 0 {
		return
	}
	deadlines, err := db.SearchDeadlines(ctx, dbPool(), wait, ids)
	if err != nil {
		log.Printf("search deadlines: %v", err)
		return
	}
	for _, o := range orders {
		if at, ok := deadlines[o.ID]; ok {
			o.SearchWaitMinutes, o.SearchExpiresAt = &wait, &at
		}
	}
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
	// Couriers see only their active tier, and nothing until approved.
	tier := profile.Tier
	if c.Role == "admin" {
		tier = ""
	} else if !canAcceptOrders(c.Role, profile.KycStatus) {
		writeJSON(w, 200, []db.RadarOrder{})
		return
	}
	orders, err := db.ListRadarOrders(ctx, dbPool(), tier, center, radius, prefs.PrefDest)
	if err != nil {
		log.Printf("list radar orders: %v", err)
		writeErr(w, 500, "query failed")
		return
	}
	for i := range orders {
		redactForOutsider(&orders[i].Order)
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
	ctx := r.Context()
	profile, err := courierProfileFor(ctx, c)
	if err != nil {
		writeErr(w, http.StatusForbidden, "courier profile required")
		return
	}
	if !canAcceptOrders(c.Role, profile.KycStatus) {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "kyc_not_approved", "kycStatus": profile.KycStatus})
		return
	}
	o, err := db.GetOrder(ctx, dbPool(), id)
	if err != nil {
		writeErr(w, http.StatusNotFound, "order not found")
		return
	}
	requireTier := c.Role != "admin"
	if requireTier && o.Tier != profile.Tier {
		writeJSON(w, http.StatusConflict, map[string]string{"error": "این سفارش برای نوع وسیلهٔ فعال شما نیست", "code": "tier_mismatch"})
		return
	}
	if err := db.AcceptOrder(ctx, dbPool(), o.ID, c.Sub, requireTier); err != nil {
		switch {
		case errors.Is(err, db.ErrCourierBusy):
			writeErr(w, http.StatusConflict, "courier has active order")
		case errors.Is(err, db.ErrOfferedToOther):
			writeJSON(w, http.StatusConflict, map[string]string{"error": "این سفارش به سفیر دیگری پیشنهاد شده است", "code": "offered_to_other"})
		case errors.Is(err, pgx.ErrNoRows):
			writeErr(w, 409, "could not accept")
		default:
			log.Printf("accept order: %v", err)
			writeErr(w, 500, "could not accept")
		}
		return
	}
	notifyAccepted(ctx, o, c.Sub)
	writeJSON(w, 200, map[string]string{"status": "matched"})
}

// earlierCouriersDispute reports a decided dispute of a courier who has since
// given the order up. Other couriers are not shown it: it names him, and it
// would hide the report button from the one who has the order now.
func earlierCouriersDispute(c *Claims, o *types.Order, d *types.WeightDispute) bool {
	return c.Role == "courier" && c.Sub != o.CustomerID && c.Sub != d.FlaggedBy && d.CustomerDecision != "pending" &&
		(o.CourierID == nil || *o.CourierID != d.FlaggedBy)
}

// redactForOutsider removes contact and payment details for couriers who have
// not taken the order.
func redactForOutsider(o *types.Order) {
	o.RecipientPhone = nil
	o.PaymentRefID = nil
	if o.Recipient != nil {
		o.Recipient.Phone = ""
	}
}

func ListOrders(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	orders, err := db.ListCustomerOrders(r.Context(), dbPool(), c.Sub)
	if err != nil {
		writeErr(w, 500, "query failed")
		return
	}
	mine := make([]*types.Order, len(orders))
	for i := range orders {
		mine[i] = &orders[i]
	}
	addSearchDeadlines(r.Context(), mine...)
	writeJSON(w, 200, orders)
}

func GetOrder(w http.ResponseWriter, r *http.Request) {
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
	if !canReadOrder(c, o) {
		writeErr(w, 403, "forbidden")
		return
	}
	participant := isOrderParticipant(c, o)
	if !participant {
		p, err := db.GetCourierProfile(r.Context(), dbPool(), c.Sub)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			writeErr(w, 500, "query failed")
			return
		}
		if err != nil || !canAcceptOrders(c.Role, p.KycStatus) || p.Tier != o.Tier {
			writeErr(w, 403, "forbidden")
			return
		}
	}
	attachOrderParties(r.Context(), o, participant)
	if !participant {
		redactForOutsider(o)
	}
	if d, err := db.GetWeightDisputeByOrder(r.Context(), dbPool(), o.ID); err == nil && !earlierCouriersDispute(c, o, d) {
		o.Dispute = d
	}
	if o.CustomerID == c.Sub {
		addSearchDeadlines(r.Context(), o)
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
	if orderFinished(o.Status) && o.Status != "delivered" {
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
	if !chatUserLimit.Allow(c.Sub) {
		writeErr(w, 429, tooManyFA)
		return
	}
	msg, err := db.AddOrderMessage(r.Context(), dbPool(), o.ID, c.Sub, role, text)
	if err != nil {
		log.Printf("order message: %v", err)
		writeErr(w, 500, "send failed")
		return
	}
	msg.Mine = true
	if c.Sub != o.CustomerID {
		pushTo(notice{Title: "پیام تازه", Body: "سفارش " + o.OrderNumber, URL: customerOrderURL(o.ID), Tag: "chat-" + o.ID}, o.CustomerID)
	}
	if c.Sub != *o.CourierID {
		pushTo(notice{Title: "پیام تازه", Body: "سفارش " + o.OrderNumber, URL: courierOrderURL(o.ID), Tag: "chat-" + o.ID}, *o.CourierID)
	}
	writeJSON(w, 201, msg)
}

func UpdateOrderStatus(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	id := chi.URLParam(r, "id")
	var body struct {
		Status        string `json:"status"`
		CashCollected bool   `json:"cashCollected"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "invalid request")
		return
	}
	switch body.Status {
	case "picked_up", "in_transit", "delivered", "cancelled":
	default:
		writeErr(w, 400, "invalid status")
		return
	}
	o, err := db.GetOrder(r.Context(), dbPool(), id)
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
		if o.CourierID != nil && *o.CourierID == c.Sub && o.CustomerID != c.Sub {
			courierCancel(w, r, c, o.ID, reason)
			return
		}
		if !cancelOrder(w, r, c, o.ID, reason) {
			return
		}
		writeJSON(w, 200, map[string]string{"status": "cancelled", "reason": reason})
		return
	}
	if body.Status == "delivered" {
		deliverOrder(w, r, c, o, body.CashCollected)
		return
	}
	// A repeated tap on a step already taken is not an error.
	if o.Status == body.Status {
		writeJSON(w, 200, map[string]string{"status": body.Status})
		return
	}
	// A courier who gave the order up meanwhile must not move it for the next one.
	var byCourier []string
	if c.Role != "admin" {
		byCourier = []string{c.Sub}
	}
	if err := db.TransitionOrderStatus(r.Context(), dbPool(), o.ID, o.Status, body.Status, byCourier...); err != nil {
		writeErr(w, 409, "invalid transition")
		return
	}
	title := map[string]string{"picked_up": "مرسوله تحویل سفیر شد", "in_transit": "مرسوله در راه است"}[body.Status]
	notifyUser(r.Context(), o.CustomerID, c.Sub, notice{
		Title: title, Body: "سفارش " + o.OrderNumber, URL: customerOrderURL(o.ID), Tag: "order-" + o.ID, OrderID: o.ID,
	})
	writeJSON(w, 200, map[string]string{"status": body.Status})
}

// cancelOrder cancels and tells the other people on the order.
func cancelOrder(w http.ResponseWriter, r *http.Request, c *Claims, id, reason string) bool {
	o, err := db.CancelOpenOrder(r.Context(), dbPool(), id, reason)
	if err != nil {
		writeCancelErr(w, err)
		return false
	}
	notifyCancelled(r.Context(), c, o, reason)
	return true
}

// courierCancel is the assigned courier giving up: the order is cancelled, or
// searches for another courier.
func courierCancel(w http.ResponseWriter, r *http.Request, c *Claims, id, reason string) {
	o, released, err := db.CourierCancelOrder(r.Context(), dbPool(), id, c.Sub, reason)
	if err != nil {
		writeCancelErr(w, err)
		return
	}
	if !released {
		notifyCancelled(r.Context(), c, o, reason)
		writeJSON(w, 200, map[string]string{"status": "cancelled", "reason": reason})
		return
	}
	notifyUser(r.Context(), o.CustomerID, c.Sub, notice{
		Title: "سفارش " + o.OrderNumber, Body: "سفیر انصراف داد. دنبال سفیر دیگری می‌گردیم.",
		URL: customerOrderURL(o.ID), Tag: "order-" + o.ID, OrderID: o.ID,
	})
	KickDispatch()
	writeJSON(w, 200, map[string]any{"status": "placed", "released": true})
}

func writeCancelErr(w http.ResponseWriter, err error) {
	if errors.Is(err, pgx.ErrNoRows) {
		writeErr(w, 409, "این سفارش دیگر قابل لغو نیست")
		return
	}
	log.Printf("cancel order: %v", err)
	writeErr(w, 500, "لغو نشد")
}

func notifyCancelled(ctx context.Context, c *Claims, o *types.Order, reason string) {
	// The reason may be free text from an admin, so it stays inside the app.
	body := "سفارش " + o.OrderNumber + " لغو شد."
	detail := body + " " + reason
	if c.Sub != o.CustomerID {
		notifyUser(ctx, o.CustomerID, c.Sub, notice{Title: "سفارش لغو شد", Body: body, Detail: detail, URL: customerOrderURL(o.ID), Tag: "order-" + o.ID, OrderID: o.ID})
	}
	if o.CourierID != nil && c.Sub != *o.CourierID {
		notifyUser(ctx, *o.CourierID, c.Sub, notice{Title: "سفارش لغو شد", Body: body, Detail: detail, URL: courierOrderURL(o.ID), Tag: "order-" + o.ID, OrderID: o.ID})
	}
}

func GetPricing(w http.ResponseWriter, r *http.Request) {
	tier := r.URL.Query().Get("tier")
	if tier == "" {
		writeErr(w, 400, "tier required")
		return
	}
	if !validTier(tier) {
		writeErr(w, 400, "tier required")
		return
	}
	rule, err := db.GetActivePricing(r.Context(), dbPool(), tier)
	if err != nil {
		writeErr(w, 404, "no pricing")
		return
	}
	writeJSON(w, 200, struct {
		*types.PricingRule
		MaxDistanceKm int `json:"maxDistanceKm"`
	}{rule, settingNumber(r.Context(), "max_order_distance_km", 0)})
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
	if body.FlaggedWeightKg <= 0 || body.FlaggedWeightKg > 2000 {
		writeErr(w, 400, "وزن واقعی را وارد کنید")
		return
	}
	o, err := db.GetOrder(r.Context(), dbPool(), id)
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
	created, err := db.FlagWeightDispute(r.Context(), dbPool(), d)
	switch {
	case errors.Is(err, db.ErrBadTransition):
		writeErr(w, 409, "در این مرحله نمی‌توان اختلاف وزن اعلام کرد")
	case err != nil:
		log.Printf("flag dispute: %v", err)
		writeErr(w, 500, "ثبت اختلاف وزن ناموفق بود")
	case !created:
		writeJSON(w, 200, d)
	default:
		notifyUser(r.Context(), o.CustomerID, c.Sub, notice{
			Title: "اختلاف وزن", Body: "سفیر وزن واقعی بسته را متفاوت اعلام کرده. قیمت جدید را تأیید یا رد کنید.",
			URL: customerOrderURL(o.ID), Tag: "order-" + o.ID, OrderID: o.ID,
		})
		writeJSON(w, 201, d)
	}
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
	o, err := db.GetOrder(r.Context(), dbPool(), id)
	if err != nil {
		writeErr(w, 404, "order not found")
		return
	}
	if !canResolveWeightMismatch(c, o) {
		writeErr(w, 403, "فقط فرستنده می‌تواند قیمت اصلاح‌شده را تأیید یا رد کند")
		return
	}
	if err := db.ApplyCustomerDisputeDecision(r.Context(), dbPool(), o.ID, decision); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeErr(w, 409, "این اختلاف دیگر قابل بررسی نیست")
			return
		}
		log.Printf("resolve dispute: %v", err)
		writeErr(w, 500, "failed")
		return
	}
	if o.CourierID != nil {
		title, body := "قیمت جدید تأیید شد", "فرستنده قیمت اصلاح‌شدهٔ سفارش "+o.OrderNumber+" را پذیرفت."
		if decision == "rejected" {
			title, body = "سفارش لغو شد", "فرستنده قیمت اصلاح‌شدهٔ سفارش "+o.OrderNumber+" را نپذیرفت."
		}
		notifyUser(r.Context(), *o.CourierID, c.Sub, notice{Title: title, Body: body, URL: courierOrderURL(o.ID), Tag: "order-" + o.ID, OrderID: o.ID})
	}
	writeJSON(w, 200, map[string]string{"decision": decision})
}

// positive is nil for a value the provider did not give.
func positive(v int) *int {
	if v <= 0 {
		return nil
	}
	return &v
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
	if n, err := db.CourierCompletedTrips(ctx, dbPool(), *o.CourierID); err == nil {
		info.CompletedTrips = n
	} else {
		log.Printf("courier trips: %v", err)
	}
	// The vehicle of a finished trip is not recorded, so only a live one is named.
	switch o.Status {
	case "matched", "picked_up", "weight_dispute_pending", "in_transit":
		info.Vehicle = activeVehicle(ctx, *o.CourierID, o.Tier)
	}
	o.Courier = info
}

func activeVehicle(ctx context.Context, courierID, tier string) *types.OrderVehicle {
	vehicles, err := db.ListVehicles(ctx, dbPool(), courierID)
	if err != nil {
		log.Printf("courier vehicle: %v", err)
		return nil
	}
	for _, v := range vehicles {
		if v.IsActive && v.Tier == tier && strings.TrimSpace(v.Title) != "" {
			return &types.OrderVehicle{Title: strings.TrimSpace(v.Title), Color: strings.TrimSpace(v.Color)}
		}
	}
	return nil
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
	base, err := storage.BaseDir()
	if err != nil {
		log.Print(err)
		return "", false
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
	if method == "wallet" && !walletEnabled {
		writeErr(w, 400, "پرداخت با کیف پول فعلاً غیرفعال است")
		return
	}
	if method != "cash" {
		writeErr(w, 400, "روش پرداخت نامعتبر است")
		return
	}
	o, err := db.GetOrder(r.Context(), dbPool(), id)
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
	if !noPaymentInDoubt(w, r, o.ID) {
		return
	}
	if !canChoosePayment(o.Status, o.PaymentStatus, o.PaidBy) {
		writeErr(w, 409, "پرداخت پس از قبول سفیر انجام می‌شود")
		return
	}
	if err := db.SetCashPayment(r.Context(), dbPool(), o.ID, c.Sub); err != nil {
		writeErr(w, 409, "ثبت پرداخت نقدی ممکن نیست")
		return
	}
	writeJSON(w, 200, map[string]string{"paymentMethod": "cash", "paidBy": "sender"})
}

// faDigits renders a non-negative number with Persian digits.
func faDigits(n int) string {
	return strings.Map(func(r rune) rune {
		if r >= '0' && r <= '9' {
			return '۰' + (r - '0')
		}
		return r
	}, strconv.Itoa(n))
}
