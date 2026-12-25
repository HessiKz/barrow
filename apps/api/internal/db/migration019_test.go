package db

// Migration 019 against a database that already holds rows. It runs only when
// TEST_MIGRATE_DATABASE_URL points at a disposable database.

import (
	"context"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"

	"github.com/barrow/api/internal/testdb"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestMigration019OnExistingData(t *testing.T) {
	dsn := os.Getenv("TEST_MIGRATE_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_MIGRATE_DATABASE_URL not set")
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
	exec := func(sql string) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql); err != nil {
			t.Fatalf("%v: %s", err, sql[:min(len(sql), 200)])
		}
	}
	str := func(sql string) (s string) {
		t.Helper()
		if err := pool.QueryRow(ctx, sql).Scan(&s); err != nil {
			t.Fatalf("%v: %s", err, sql)
		}
		return
	}
	apply := func(file string) {
		t.Helper()
		sql, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		exec(string(sql))
	}
	exec(`DROP SCHEMA public CASCADE; CREATE SCHEMA public`)
	files, _ := filepath.Glob("../migrations/*.up.sql")
	sort.Strings(files)
	for _, f := range files {
		if filepath.Base(f) < "019" {
			apply(f)
		}
	}
	const cust, cour, other = "'00000000-0000-4000-8000-000000000001'", "'00000000-0000-4000-8000-000000000002'", "'00000000-0000-4000-8000-000000000003'"
	exec(`INSERT INTO users (id, phone, role) VALUES (` + cust + `,'09010000001','customer'),(` + cour + `,'09010000002','courier'),(` + other + `,'09010000003','courier')`)
	exec(`INSERT INTO courier_profiles (user_id, tier, national_id_photo_url, selfie_photo_url, kyc_status)
		VALUES (` + cour + `,'on_foot','a','b','approved'),(` + other + `,'on_foot','a','b','rejected')`)
	exec(`INSERT INTO pricing_rules (tier, base_fee, per_km_rate, set_by_admin_id) VALUES ('on_foot',1,1,` + cust + `)`)
	order := func(n, status, method, paid string, price string) {
		exec(`INSERT INTO orders (order_number, customer_id, courier_id, tier, origin_address, origin_lat, origin_lng,
			destination_address, dest_lat, dest_lng, parcel_description, declared_weight_kg, quoted_price, final_price, pricing_rule_id, status, payment_method, payment_status)
			SELECT '` + n + `',` + cust + `,` + cour + `,'on_foot','a',35,51,'b',35,51,'x',1,100000,` + price + `,id,'` + status + `','` + method + `','` + paid + `' FROM pricing_rules LIMIT 1`)
	}
	order("90000001", "picked_up", "online", "paid", "130000") // paid, then the price was raised
	order("90000002", "in_transit", "wallet", "paid", "NULL")
	order("90000003", "matched", "cash", "pending", "NULL")
	order("90000004", "delivered", "online", "paid", "NULL")
	exec(`INSERT INTO payments (order_id, authority, amount, status) SELECT id,'A1',100000,'verified' FROM orders WHERE order_number='90000001'`)
	exec(`INSERT INTO wallets (user_id, balance) VALUES (` + cust + `,5000),(` + cour + `,7000)`)
	exec(`INSERT INTO wallet_transactions (wallet_id, type, amount, description, reference_id, order_id)
		SELECT w.id,'debit',100000,'x','order:'||o.id, o.id FROM wallets w, orders o WHERE w.user_id=` + cust + ` AND o.order_number='90000002'`)
	// History that already holds a duplicated reference.
	exec(`INSERT INTO wallet_transactions (wallet_id, amount, reference_id) SELECT id, 10, 'dup' FROM wallets, generate_series(1,2)`)
	exec(`INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, updated_at) VALUES
		(` + cour + `,'https://p.example/1','k','a',now()-interval '1 day'),(` + other + `,'https://p.example/1','k','a',now())`)
	exec(`INSERT INTO otp_codes (phone, code, purpose, expires_at) VALUES ('09010000001','123456','login',now())`)
	// The old API let a user open a ticket of any kind with any payload.
	exec(`INSERT INTO support_tickets (user_id, subject, kind, payload) VALUES (` + cust + `,'s','refund','{"amount":9000000,"orderId":"x"}')`)

	before := str(`SELECT (SELECT count(*) FROM users)||' '||(SELECT count(*) FROM orders)||' '||(SELECT count(*) FROM wallet_transactions)||' '||(SELECT sum(balance) FROM wallets)||' '||(SELECT count(*) FROM payments)`)
	apply("../migrations/019_hardening.up.sql")
	apply("../migrations/020_payment_check.up.sql")
	check := func() {
		t.Helper()
		if got := str(`SELECT (SELECT count(*) FROM users)||' '||(SELECT count(*) FROM orders)||' '||(SELECT count(*) FROM wallet_transactions)||' '||(SELECT sum(balance) FROM wallets)||' '||(SELECT count(*) FROM payments)`); got != before {
			t.Fatalf("money or rows changed: %s -> %s", before, got)
		}
		for n, want := range map[string]string{"90000001": "100000", "90000002": "100000", "90000003": "null", "90000004": "null"} {
			if got := str(`SELECT COALESCE(paid_amount::text,'null') FROM orders WHERE order_number='` + n + `'`); got != want {
				t.Fatalf("order %s paid_amount %s want %s", n, got, want)
			}
		}
	}
	check()
	if got := str(`SELECT kind FROM support_tickets`); got != "support" {
		t.Fatalf("a forged ticket is still of kind %s", got)
	}
	if got := str(`SELECT user_id::text FROM push_subscriptions`); got != strings.Trim(other, "'") {
		t.Fatal("kept the older subscription")
	}
	// Run again by hand after the new API created a real refund ticket.
	exec(`UPDATE support_tickets SET kind='refund'`)
	apply("../migrations/019_hardening.up.sql")
	check()
	if got := str(`SELECT kind FROM support_tickets`); got != "refund" {
		t.Fatalf("a real refund ticket was relabelled %s", got)
	}

	// It gives up instead of queueing behind a long transaction and stalling the app.
	exec(`ALTER TABLE orders DROP COLUMN paid_amount`)
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `LOCK TABLE orders IN ACCESS SHARE MODE`); err != nil {
		t.Fatal(err)
	}
	sql, _ := os.ReadFile("../migrations/019_hardening.up.sql")
	ctx2, cancel := context.WithTimeout(ctx, 15*1e9)
	defer cancel()
	if _, err := pool.Exec(ctx2, string(sql)); err == nil || !strings.Contains(err.Error(), "lock timeout") {
		t.Fatalf("expected a lock timeout, got %v", err)
	}
}
