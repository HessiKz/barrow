package handlers

import (
	"context"
	"log"
	"strconv"
	"strings"
	"time"

	"github.com/barrow/api/internal/db"
)

var latinDigits = strings.NewReplacer(
	"۰", "0", "۱", "1", "۲", "2", "۳", "3", "۴", "4", "۵", "5", "۶", "6", "۷", "7", "۸", "8", "۹", "9",
	"٠", "0", "١", "1", "٢", "2", "٣", "3", "٤", "4", "٥", "5", "٦", "6", "٧", "7", "٨", "8", "٩", "9")

// parseSetting reads a whole number typed with Latin, Persian or Arabic digits.
// Only the digits are converted: "1.5" and "-5" must not turn into 15 and 5.
func parseSetting(raw string) (int, error) {
	return strconv.Atoi(strings.TrimSpace(latinDigits.Replace(raw)))
}

// settingNumber reads a non-negative admin setting.
func settingNumber(ctx context.Context, key string, fallback int) int {
	if dbPool() == nil {
		return fallback
	}
	raw, err := db.GetSetting(ctx, dbPool(), key)
	if err != nil {
		return fallback
	}
	n, err := parseSetting(raw)
	if err != nil || n < 0 {
		return fallback
	}
	return n
}

// RunSweeper does periodic housekeeping until ctx ends.
func RunSweeper(ctx context.Context) {
	tick := time.NewTicker(time.Minute)
	defer tick.Stop()
	for {
		expireUnmatched(ctx)
		reconcilePayments(ctx)
		dispatchHousekeeping(ctx)
		if err := db.PurgeOTPs(ctx, dbPool()); err != nil && ctx.Err() == nil {
			log.Printf("purge otp codes: %v", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		}
	}
}

// expireUnmatched cancels orders older than max_courier_wait_min (0 disables).
func expireUnmatched(ctx context.Context) {
	wait := settingNumber(ctx, "max_courier_wait_min", 30)
	if wait == 0 {
		if err := db.ForgetExpiryStart(ctx, dbPool()); err != nil && ctx.Err() == nil {
			log.Printf("expire orders: %v", err)
		}
		return
	}
	expired, err := db.ExpireUnmatchedOrders(ctx, dbPool(), wait)
	if err != nil {
		if ctx.Err() == nil {
			log.Printf("expire orders: %v", err)
		}
		return
	}
	for _, o := range expired {
		notifyUser(ctx, o.CustomerID, "", notice{
			Title: "سفیری پیدا نشد",
			Body:  "سفارش " + o.OrderNumber + " لغو شد چون سفیری آن را نپذیرفت. می‌توانید دوباره ثبت کنید.",
			URL:   customerOrderURL(o.ID), Tag: "order-" + o.ID, OrderID: o.ID,
		})
	}
}
