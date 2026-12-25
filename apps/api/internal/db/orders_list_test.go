package db

// The customer and courier order lists: running orders first, then newest first, capped at
// orderListCap. It runs only when TEST_ORDERS_DATABASE_URL points at a disposable database,
// because it wipes the public schema.

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"testing"
	"time"

	"github.com/barrow/api/internal/testdb"
	"github.com/barrow/api/internal/types"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestOrderListsKeepRunningOrdersFirst(t *testing.T) {
	dsn := os.Getenv("TEST_ORDERS_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_ORDERS_DATABASE_URL not set")
	}
	if err := testdb.Check(dsn); err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	if _, err := pool.Exec(ctx, `DROP SCHEMA public CASCADE; CREATE SCHEMA public`); err != nil {
		t.Fatal(err)
	}
	files, _ := filepath.Glob("../migrations/*.up.sql")
	sort.Strings(files)
	for _, f := range files {
		sql, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := pool.Exec(ctx, string(sql)); err != nil {
			t.Fatalf("%s: %v", f, err)
		}
	}

	var customer, courier, rule string
	if err := pool.QueryRow(ctx, `INSERT INTO users (phone, role, full_name, phone_verified, password_hash, referral_code)
		VALUES ('09000000911','customer','مشتری آزمون',true,'x','T901') RETURNING id::text`).Scan(&customer); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `INSERT INTO users (phone, role, full_name, phone_verified, password_hash, referral_code)
		VALUES ('09000000921','courier','سفیر آزمون',true,'x','T921') RETURNING id::text`).Scan(&courier); err != nil {
		t.Fatal(err)
	}
	var admin string
	if err := pool.QueryRow(ctx, `INSERT INTO users (phone, role, full_name, phone_verified, password_hash, referral_code)
		VALUES ('09000000901','admin','مدیر آزمون',true,'x','T001') RETURNING id::text`).Scan(&admin); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `INSERT INTO pricing_rules (tier, base_fee, per_km_rate, min_fee, weight_surcharge_threshold, weight_surcharge_per_kg, set_by_admin_id)
		VALUES ('on_foot',30000,12000,40000,5,3000,$1) RETURNING id::text`, admin).Scan(&rule); err != nil {
		t.Fatal(err)
	}
	insert := func(num int, status string, created time.Time) string {
		t.Helper()
		var id string
		if err := pool.QueryRow(ctx, `INSERT INTO orders (order_number, customer_id, courier_id, tier, origin_address, origin_lat, origin_lng,
			destination_address, dest_lat, dest_lng, parcel_description, declared_weight_kg, quoted_price, pricing_rule_id,
			status, paid_by, created_at, updated_at)
			VALUES ($1,$2,$3,'on_foot','مبدأ',35.7,51.4,'مقصد',35.6,51.3,'بسته',1,50000,$4,$5,'sender',$6,$6)
			RETURNING id::text`, fmt.Sprintf("T%04d", num), customer, courier, rule, status, created).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}

	// One running order from long ago, a newer running one, then 60 cancelled orders newer than both.
	now := time.Now()
	old := insert(1, "in_transit", now.Add(-200*24*time.Hour))
	newer := insert(2, "matched", now.Add(-72*time.Hour))
	for i := 1; i <= 60; i++ {
		insert(100+i, "cancelled", now.Add(-time.Duration(i)*time.Hour))
	}

	check := func(name string, orders []string) {
		t.Helper()
		if len(orders) != orderListCap {
			t.Fatalf("%s: %d orders, want the cap of %d", name, len(orders), orderListCap)
		}
		if orders[0] != newer || orders[1] != old {
			t.Fatalf("%s: running orders must lead, newest first; got %s, %s", name, orders[0], orders[1])
		}
	}
	customerOrders, err := ListCustomerOrders(ctx, pool, customer)
	if err != nil {
		t.Fatal("customer", err)
	}
	check("customer", orderIDs(customerOrders))
	courierOrders, err := ListCourierOrders(ctx, pool, courier)
	if err != nil {
		t.Fatal("courier", err)
	}
	check("courier", orderIDs(courierOrders))
}

func orderIDs(orders []types.Order) []string {
	out := make([]string, 0, len(orders))
	for _, o := range orders {
		out = append(out, o.ID)
	}
	return out
}
