package handlers

import (
	"context"
	"testing"
	"time"

	"github.com/barrow/api/internal/db"
	"github.com/go-chi/chi/v5"
)

// The order pages get the route time, the courier's real trip count and, only
// while the trip is under way, the vehicle.
func TestLiveOrderFacts(t *testing.T) {
	e := setup(t)
	old := routeFn
	t.Cleanup(func() { routeFn = old })
	routeFn = func(_, _, _, _ float64) (int, int, error) { return 2000, 1500, nil }
	cust, cour := e.user("customer"), e.courier("on_foot", "approved")
	for _, s := range []string{"delivered", "closed", "cancelled"} {
		e.order(cust, cour, s, "cash")
	}
	e.exec(`INSERT INTO courier_vehicles (courier_id, tier, title, color, is_active)
		VALUES ($1,'on_foot','کوله','آبی',true)`, cour.id)

	code, made, raw := e.call(cust, "POST", "/api/orders", `{"tier":"on_foot","originAddress":"a","originLat":35.7,"originLng":51.4,
		"destAddress":"b","destLat":35.71,"destLng":51.41,"recipientName":"گیرنده","recipientPhone":"09120000000"}`)
	if code != 201 || made["walkingDurationSec"] != float64(1500) {
		t.Fatalf("create: %d %s", code, raw)
	}
	id := made["id"].(string)
	courierOf := func() map[string]any {
		t.Helper()
		code, out, raw := e.call(cust, "GET", "/api/orders/"+id, "")
		c, _ := out["courier"].(map[string]any)
		if code != 200 || c == nil || out["walkingDurationSec"] != float64(1500) {
			t.Fatalf("order: %d %s", code, raw)
		}
		return c
	}
	e.exec(`UPDATE orders SET courier_id=$2, status='matched' WHERE id=$1`, id, cour.id)
	c := courierOf()
	v, _ := c["vehicle"].(map[string]any)
	if c["completedTrips"] != float64(2) || v["title"] != "کوله" || v["color"] != "آبی" {
		t.Errorf("courier: %v", c)
	}
	e.exec(`UPDATE orders SET status='delivered' WHERE id=$1`, id)
	if c = courierOf(); c["vehicle"] != nil || c["completedTrips"] != float64(3) {
		t.Errorf("finished: %v", c)
	}
}

// Earnings come from the delivered orders, per Tehran day of the week.
func TestCourierWeekByDay(t *testing.T) {
	e := setup(t)
	r := chi.NewRouter()
	r.Get("/stats", GetCourierStats)
	e.router = r
	cust, cour := e.user("customer"), e.courier("on_foot", "approved")
	tehran, err := time.LoadLocation("Asia/Tehran")
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now().In(tehran)
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, tehran)
	todayIndex := (int(today.Weekday()) + 1) % 7 // Saturday is 0
	start := today.AddDate(0, 0, -todayIndex)
	add := func(at time.Time, status string, payout int) {
		id := e.order(cust, cour, status, "cash")
		e.exec(`UPDATE orders SET delivered_at=$2, courier_payout=$3 WHERE id=$1`, id, at, payout)
	}
	add(today.Add(time.Minute), "delivered", 30000)
	add(today.Add(2*time.Minute), "closed", 20000)
	add(start, "delivered", 7000)                    // first minute of Saturday
	add(start.Add(-time.Minute), "delivered", 90000) // last week
	add(today.Add(time.Minute), "cancelled", 80000)

	stats, err := db.GetCourierStats(context.Background(), e.pool, cour.id)
	if err != nil {
		t.Fatal(err)
	}
	if len(stats.WeekDays) != 7 {
		t.Fatalf("days: %+v", stats.WeekDays)
	}
	want := [7]db.EarnDay{}
	want[0] = db.EarnDay{Trips: 1, Earnings: 7000}
	want[todayIndex].Trips += 2
	want[todayIndex].Earnings += 50000
	for i, d := range stats.WeekDays {
		if d.Date != start.AddDate(0, 0, i).Format("2006-01-02") || d.Trips != want[i].Trips || d.Earnings != want[i].Earnings {
			t.Errorf("day %d: %+v, want %+v", i, d, want[i])
		}
	}
	if stats.TodayTrips != want[todayIndex].Trips || stats.TodayEarnings != want[todayIndex].Earnings ||
		stats.WeekTrips != 3 || stats.WeekEarnings != 57000 || stats.CompletedTrips != 4 {
		t.Errorf("totals: %+v", stats)
	}
	if code, out, raw := e.call(cour, "GET", "/stats", ""); code != 200 || len(out["weekDays"].([]any)) != 7 {
		t.Errorf("stats: %d %s", code, raw)
	}
}
