package handlers

import (
	"context"
	"errors"
	"log"
	"net/http"

	"github.com/barrow/api/internal/db"
	"github.com/barrow/api/internal/types"
	"github.com/jackc/pgx/v5"
)

// deliveryInput gathers the commission and referral rules in force for an order.
func deliveryInput(ctx context.Context, o *types.Order, cashCollected bool) (db.DeliverInput, error) {
	var rule *commissionInput
	ruleID := ""
	if cr, err := db.GetActiveCommission(ctx, dbPool(), o.Tier); err == nil {
		rule = &commissionInput{Type: cr.CommissionType, Value: cr.CommissionValue}
		ruleID = cr.ID
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return db.DeliverInput{}, err
	}
	defPct := settingNumber(ctx, "default_commission_pct", 15)
	cfg := loadReferralSettings(ctx)
	return db.DeliverInput{
		OrderID:          o.ID,
		CashCollected:    cashCollected,
		CommissionRuleID: ruleID,
		Split: func(fare int) (int, int) {
			s := splitFare(fare, rule, defPct)
			return s.Commission, s.Payout
		},
		ReferralShare: func(role string, commission int) int {
			if !cfg.Enabled {
				return 0
			}
			return referralShare(commission, referrerPct(cfg, role))
		},
	}, nil
}

func deliverOrder(w http.ResponseWriter, r *http.Request, c *Claims, o *types.Order, cashCollected bool) {
	assigned := o.CourierID != nil && *o.CourierID == c.Sub
	if cashCollected && !assigned {
		writeErr(w, 403, "فقط سفیر همین سفارش می‌تواند دریافت وجه نقد را ثبت کند")
		return
	}
	// Ask the gateway again before any cash changes hands.
	if o.Status == "in_transit" && resolvePaymentChecks(r.Context(), o.ID) &&
		(cashCollected || (o.PaymentMethod != nil && *o.PaymentMethod == "cash")) {
		writeJSON(w, http.StatusConflict, map[string]string{
			"error": "پرداخت آنلاین تأیید شد. وجه نقد نگیرید و دوباره تحویل را ثبت کنید",
			"code":  "paid_online",
		})
		return
	}
	in, err := deliveryInput(r.Context(), o, cashCollected)
	if err != nil {
		log.Printf("commission rule for order %s: %v", o.ID, err)
		writeErr(w, 500, "ثبت تحویل ناموفق بود")
		return
	}
	res, err := db.DeliverOrder(r.Context(), dbPool(), in)
	var unpaid *db.PaymentRequiredError
	switch {
	case errors.As(err, &unpaid):
		writeJSON(w, http.StatusConflict, map[string]any{
			"error":     "هزینه هنوز دریافت نشده است",
			"code":      "payment_required",
			"amountDue": unpaid.AmountDue,
		})
		return
	case errors.Is(err, db.ErrPaymentCheckPending):
		writePaymentCheckPending(w)
		return
	case errors.Is(err, db.ErrBadTransition):
		writeErr(w, 409, "invalid transition")
		return
	case err != nil:
		log.Printf("deliver order %s: %v", o.ID, err)
		writeErr(w, 500, "ثبت تحویل ناموفق بود")
		return
	}
	if !res.AlreadyDelivered {
		notifyUser(r.Context(), o.CustomerID, c.Sub, notice{
			Title: "مرسوله تحویل شد", Body: "سفارش " + o.OrderNumber + " تحویل داده شد.",
			URL: customerOrderURL(o.ID), Tag: "order-" + o.ID, OrderID: o.ID,
		})
		if res.RefundDue > 0 {
			url := "/customer/support"
			ticketID, err := db.RefundTicketID(r.Context(), dbPool(), o.ID)
			if err != nil {
				log.Printf("refund ticket of order %s: %v", o.ID, err)
			} else {
				url = ticketURL(r.Context(), o.CustomerID, ticketID)
			}
			notifyUser(r.Context(), o.CustomerID, c.Sub, notice{
				Title: "بازگشت وجه", Body: "مبلغ اضافه سفارش " + o.OrderNumber + " برای بازگشت در پشتیبانی ثبت شد.",
				URL: url, Tag: "refund-" + o.ID, OrderID: o.ID, TicketID: ticketID,
			})
		}
	}
	writeJSON(w, 200, map[string]any{"status": "delivered", "cashCollected": res.CashHeld})
}
