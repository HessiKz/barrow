package handlers

import (
	"context"
	"errors"
	"log"
	"net/http"
	"regexp"
	"strconv"
	"time"

	"github.com/barrow/api/internal/db"
	"github.com/barrow/api/internal/types"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

var offerIDRE = regexp.MustCompile(`^[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$`)

type offerView struct {
	ID          string        `json:"id"`
	Order       db.RadarOrder `json:"order"`
	ETASec      int           `json:"etaSec"`
	ETASource   string        `json:"etaSource"`
	DistanceM   int           `json:"distanceM"`
	OnMyWay     bool          `json:"onMyWay"`
	OfferedAt   time.Time     `json:"offeredAt"`
	ExpiresAt   time.Time     `json:"expiresAt"`
	RemainingMs int64         `json:"remainingMs"`
	TotalMs     int64         `json:"totalMs"`
}

// GetCourierOffer is the order waiting for this courier's answer, if any.
func GetCourierOffer(w http.ResponseWriter, r *http.Request) {
	c, ok := requireCourierActor(w, r)
	if !ok {
		return
	}
	mode, err := db.DispatchMode(r.Context(), dbPool())
	if err != nil {
		log.Printf("courier offer: %v", err)
		writeErr(w, 500, "query failed")
		return
	}
	answer := map[string]any{"mode": mode, "offer": nil}
	if mode == db.DispatchOn {
		o, err := db.PendingOffer(r.Context(), dbPool(), c.Sub)
		switch {
		case errors.Is(err, pgx.ErrNoRows):
		case err != nil:
			log.Printf("courier offer: %v", err)
			writeErr(w, 500, "query failed")
			return
		default:
			redactForOutsider(&o.Order)
			answer["offer"] = offerView{
				ID:     o.ID,
				Order:  db.RadarOrder{Order: o.Order, PickupDistanceM: &o.DistanceM, DestMatchM: o.DestDistM},
				ETASec: o.ETAS, ETASource: o.ETASource, DistanceM: o.DistanceM, OnMyWay: o.OnMyWay,
				OfferedAt: o.OfferedAt, ExpiresAt: o.ExpiresAt,
				RemainingMs: o.Remaining.Milliseconds(), TotalMs: o.ExpiresAt.Sub(o.OfferedAt).Milliseconds(),
			}
		}
	}
	writeJSON(w, 200, answer)
}

func writeOfferErr(w http.ResponseWriter, err error) {
	code, message := "", ""
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		writeErr(w, 404, "پیشنهاد پیدا نشد")
		return
	case errors.Is(err, db.ErrOfferExpired):
		code, message = "offer_expired", "زمان این پیشنهاد تمام شد"
	case errors.Is(err, db.ErrOfferCancelled):
		code, message = "offer_cancelled", "این سفارش لغو شد"
	case errors.Is(err, db.ErrCourierBusy):
		code, message = "courier_busy", "شما یک سفر در جریان دارید"
	case errors.Is(err, db.ErrTierMismatch):
		code, message = "tier_mismatch", "این سفارش برای نوع وسیلهٔ فعال شما نیست"
	case errors.Is(err, db.ErrOfferAccepted):
		code, message = "offer_accepted", "این پیشنهاد را قبلاً پذیرفته‌اید"
	default:
		log.Printf("offer: %v", err)
		writeErr(w, 500, "could not answer the offer")
		return
	}
	writeJSON(w, 409, map[string]string{"error": message, "code": code})
}

func AcceptCourierOffer(w http.ResponseWriter, r *http.Request) {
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
	if !canAcceptOrders(c.Role, profile.KycStatus) {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "kyc_not_approved", "kycStatus": profile.KycStatus})
		return
	}
	id := chi.URLParam(r, "id")
	if !offerIDRE.MatchString(id) {
		writeOfferErr(w, pgx.ErrNoRows)
		return
	}
	o, repeated, err := db.AcceptOffer(ctx, dbPool(), id, c.Sub)
	if err != nil {
		writeOfferErr(w, err)
		return
	}
	if !repeated {
		notifyAccepted(ctx, o, c.Sub)
	}
	writeJSON(w, 200, map[string]string{"status": "matched", "orderId": o.ID})
}

func DeclineCourierOffer(w http.ResponseWriter, r *http.Request) {
	c, ok := requireCourierActor(w, r)
	if !ok {
		return
	}
	id := chi.URLParam(r, "id")
	if !offerIDRE.MatchString(id) {
		writeOfferErr(w, pgx.ErrNoRows)
		return
	}
	if err := db.DeclineOffer(r.Context(), dbPool(), id, c.Sub); err != nil {
		writeOfferErr(w, err)
		return
	}
	KickDispatch()
	writeJSON(w, 200, map[string]string{"status": "declined"})
}

func notifyAccepted(ctx context.Context, o *types.Order, courierID string) {
	notifyUser(ctx, o.CustomerID, courierID, notice{
		Title: "سفیر پیدا شد", Body: "سفارش " + o.OrderNumber + " پذیرفته شد.",
		URL: customerOrderURL(o.ID), Tag: "order-" + o.ID, OrderID: o.ID,
	})
}

// addDispatch tells the sender how the search for their placed orders is going.
// It adds nothing unless the dispatch mode is on.
func addDispatch(ctx context.Context, orders ...*types.Order) {
	var ids []string
	for _, o := range orders {
		if o.Status == "placed" {
			ids = append(ids, o.ID)
		}
	}
	if len(ids) == 0 || dbPool() == nil {
		return
	}
	states, err := db.DispatchStatuses(ctx, dbPool(), ids)
	if err != nil {
		log.Printf("dispatch status: %v", err)
		return
	}
	for _, o := range orders {
		if s, ok := states[o.ID]; ok {
			o.Dispatch = &s
		}
	}
}

// DispatchMetrics is the numbers of the last hours, for an admin.
func DispatchMetrics(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	hours := 24
	if v := r.URL.Query().Get("hours"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 || n > 90*24 {
			writeJSON(w, 400, map[string]string{"error": "بازهٔ زمانی نامعتبر است", "field": "hours"})
			return
		}
		hours = n
	}
	m, err := db.GetDispatchMetrics(r.Context(), dbPool(), hours)
	if err != nil {
		log.Printf("dispatch metrics: %v", err)
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, struct {
		*db.DispatchMetrics
		Ticks map[string]any `json:"ticks"`
	}{m, dispatchStats.snapshot()})
}
