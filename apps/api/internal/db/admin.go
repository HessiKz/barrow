package db

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/barrow/api/internal/types"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type AdminOverview struct {
	OrdersToday    int            `json:"ordersToday"`
	RevenueToday   int            `json:"revenueToday"`
	OnlineCouriers int            `json:"onlineCouriers"`
	TotalCouriers  int            `json:"totalCouriers"`
	NewCustomers   int            `json:"newCustomers"`
	PendingKYC     int            `json:"pendingKyc"`
	OpenTickets    int            `json:"openTickets"`
	OpenDisputes   int            `json:"openDisputes"`
	WeeklyRevenue  []AdminDayAmt  `json:"weeklyRevenue"`
	TierShare      []AdminTierCnt `json:"tierShare"`
	RecentOrders   []AdminOrder   `json:"recentOrders"`
	RecentActivity []AdminEvent   `json:"recentActivity"`
}

type AdminDayAmt struct {
	Day    string `json:"day"`
	Amount int    `json:"amount"`
}

type AdminTierCnt struct {
	Tier  string `json:"tier"`
	Count int    `json:"count"`
}

type AdminEvent struct {
	Text      string    `json:"text"`
	CreatedAt time.Time `json:"createdAt"`
}

type AdminOrder struct {
	ID               string               `json:"id"`
	OrderNumber      string               `json:"orderNumber"`
	CustomerName     string               `json:"customerName"`
	CustomerPhone    string               `json:"customerPhone"`
	CourierName      string               `json:"courierName"`
	CourierPhone     string               `json:"courierPhone"`
	CourierID        *string              `json:"courierId,omitempty"`
	CustomerID       string               `json:"customerId"`
	Tier             string               `json:"tier"`
	OriginAddress    string               `json:"originAddress"`
	DestAddress      string               `json:"destinationAddress"`
	OriginLat        float64              `json:"originLat"`
	OriginLng        float64              `json:"originLng"`
	DestLat          float64              `json:"destLat"`
	DestLng          float64              `json:"destLng"`
	WalkingDistanceM *int                 `json:"walkingDistanceM,omitempty"`
	DeclaredWeightKg float64              `json:"declaredWeightKg"`
	QuotedPrice      int                  `json:"quotedPrice"`
	FinalPrice       *int                 `json:"finalPrice,omitempty"`
	Status           string               `json:"status"`
	PaymentMethod    *string              `json:"paymentMethod,omitempty"`
	PaymentStatus    string               `json:"paymentStatus"`
	PaymentRefID     *string              `json:"paymentRefId,omitempty"`
	PaidBy           string               `json:"paidBy,omitempty"`
	MatchedAt        *time.Time           `json:"matchedAt,omitempty"`
	PickedUpAt       *time.Time           `json:"pickedUpAt,omitempty"`
	DeliveredAt      *time.Time           `json:"deliveredAt,omitempty"`
	CancelledAt      *time.Time           `json:"cancelledAt,omitempty"`
	CreatedAt        time.Time            `json:"createdAt"`
	Messages         []types.OrderMessage `json:"messages,omitempty"`
	MessageCount     int                  `json:"messageCount"`
}

type AdminChatThread struct {
	OrderID      string    `json:"orderId"`
	OrderNumber  string    `json:"orderNumber"`
	CustomerName string    `json:"customerName"`
	CourierName  string    `json:"courierName"`
	LastMessage  string    `json:"lastMessage"`
	LastRole     string    `json:"lastRole"`
	LastAt       time.Time `json:"lastAt"`
	MessageCount int       `json:"messageCount"`
	Status       string    `json:"status"`
}

const adminOrderSelect = `
	o.id, o.order_number,
	COALESCE(NULLIF(cu.full_name, ''), cu.phone), cu.phone,
	COALESCE(NULLIF(co.full_name, ''), COALESCE(co.phone, '')), COALESCE(co.phone, ''),
	o.courier_id, o.customer_id, o.tier::text,
	o.origin_address, o.destination_address,
	o.origin_lat::float8, o.origin_lng::float8, o.dest_lat::float8, o.dest_lng::float8,
	o.walking_distance_m, o.declared_weight_kg::float8,
	o.quoted_price::int, o.final_price::int,
	o.status::text, o.payment_method::text, o.payment_status::text, o.payment_ref_id, COALESCE(o.paid_by, 'sender'),
	o.matched_at, o.picked_up_at, o.delivered_at, o.cancelled_at, o.created_at`

func scanAdminOrder(row pgx.Row) (AdminOrder, error) {
	var o AdminOrder
	err := row.Scan(
		&o.ID, &o.OrderNumber,
		&o.CustomerName, &o.CustomerPhone,
		&o.CourierName, &o.CourierPhone,
		&o.CourierID, &o.CustomerID, &o.Tier,
		&o.OriginAddress, &o.DestAddress,
		&o.OriginLat, &o.OriginLng, &o.DestLat, &o.DestLng,
		&o.WalkingDistanceM, &o.DeclaredWeightKg,
		&o.QuotedPrice, &o.FinalPrice,
		&o.Status, &o.PaymentMethod, &o.PaymentStatus, &o.PaymentRefID, &o.PaidBy,
		&o.MatchedAt, &o.PickedUpAt, &o.DeliveredAt, &o.CancelledAt, &o.CreatedAt,
	)
	return o, err
}

func AdminOverviewStats(ctx context.Context, pool *pgxpool.Pool) (*AdminOverview, error) {
	out := &AdminOverview{
		WeeklyRevenue:  []AdminDayAmt{},
		TierShare:      []AdminTierCnt{},
		RecentOrders:   []AdminOrder{},
		RecentActivity: []AdminEvent{},
	}
	err := pool.QueryRow(ctx, `
		SELECT
			(SELECT count(*) FROM orders WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Tehran') AT TIME ZONE 'Asia/Tehran'),
			(SELECT COALESCE(SUM(COALESCE(final_price, quoted_price)), 0)::int FROM orders
			  WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Tehran') AT TIME ZONE 'Asia/Tehran'
			    AND status <> 'cancelled'),
			(SELECT count(*) FROM courier_profiles WHERE is_online AND last_seen_at > now() - interval '`+PresenceWindow+`'),
			(SELECT count(*) FROM courier_profiles),
			(SELECT count(*) FROM users WHERE role='customer' AND created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Tehran') AT TIME ZONE 'Asia/Tehran'),
			(SELECT count(*) FROM courier_profiles WHERE kyc_status='pending'),
			(SELECT count(*) FROM support_tickets WHERE status IN ('open','answered')),
			(SELECT count(*) FROM weight_disputes WHERE customer_decision='pending')
	`).Scan(&out.OrdersToday, &out.RevenueToday, &out.OnlineCouriers, &out.TotalCouriers,
		&out.NewCustomers, &out.PendingKYC, &out.OpenTickets, &out.OpenDisputes)
	if err != nil {
		return nil, err
	}

	weekRows, err := pool.Query(ctx, `
		SELECT to_char((d AT TIME ZONE 'Asia/Tehran'), 'YYYY-MM-DD'),
		       COALESCE((SELECT SUM(COALESCE(final_price, quoted_price))::int
		                 FROM orders o
		                 WHERE o.status <> 'cancelled'
		                   AND date_trunc('day', o.created_at AT TIME ZONE 'Asia/Tehran') = d), 0)
		FROM generate_series(
			date_trunc('day', (now() AT TIME ZONE 'Asia/Tehran') - interval '6 days'),
			date_trunc('day', now() AT TIME ZONE 'Asia/Tehran'),
			interval '1 day'
		) AS d`)
	if err != nil {
		return nil, err
	}
	defer weekRows.Close()
	for weekRows.Next() {
		var row AdminDayAmt
		if err := weekRows.Scan(&row.Day, &row.Amount); err != nil {
			return nil, err
		}
		out.WeeklyRevenue = append(out.WeeklyRevenue, row)
	}

	tierRows, err := pool.Query(ctx, `SELECT tier::text, count(*)::int FROM orders GROUP BY tier`)
	if err != nil {
		return nil, err
	}
	defer tierRows.Close()
	for tierRows.Next() {
		var row AdminTierCnt
		if err := tierRows.Scan(&row.Tier, &row.Count); err != nil {
			return nil, err
		}
		out.TierShare = append(out.TierShare, row)
	}

	orders, err := ListAdminOrders(ctx, pool, "", "", "", 8)
	if err != nil {
		return nil, err
	}
	out.RecentOrders = orders

	actRows, err := pool.Query(ctx, `
		SELECT text, created_at FROM (
			SELECT 'سفارش ' || order_number || ' ثبت شد' AS text, created_at FROM orders
			UNION ALL
			SELECT 'سفارش ' || order_number || ' تحویل شد', delivered_at FROM orders WHERE delivered_at IS NOT NULL
			UNION ALL
			SELECT 'سفارش ' || order_number || ' لغو شد', cancelled_at FROM orders WHERE cancelled_at IS NOT NULL
			UNION ALL
			SELECT COALESCE(NULLIF(u.full_name, ''), u.phone) || ' درخواست احراز فرستاد', cp.updated_at
			  FROM courier_profiles cp JOIN users u ON u.id=cp.user_id
			  WHERE cp.kyc_status='pending'
			UNION ALL
			SELECT 'کاربر جدید ' || COALESCE(NULLIF(full_name, ''), phone), created_at FROM users
		) e WHERE created_at IS NOT NULL
		ORDER BY created_at DESC LIMIT 8`)
	if err != nil {
		return nil, err
	}
	defer actRows.Close()
	for actRows.Next() {
		var ev AdminEvent
		if err := actRows.Scan(&ev.Text, &ev.CreatedAt); err != nil {
			return nil, err
		}
		out.RecentActivity = append(out.RecentActivity, ev)
	}
	return out, nil
}

func ListAdminOrders(ctx context.Context, pool *pgxpool.Pool, q, status, tier string, limit int) ([]AdminOrder, error) {
	if limit <= 0 || limit > 200 {
		limit = 80
	}
	args := []any{}
	where := []string{"true"}
	n := 1
	if q != "" {
		where = append(where, fmt.Sprintf(`(o.order_number ILIKE $%d OR cu.phone ILIKE $%d OR cu.full_name ILIKE $%d OR co.phone ILIKE $%d OR co.full_name ILIKE $%d)`, n, n, n, n, n))
		args = append(args, "%"+q+"%")
		n++
	}
	switch status {
	case "active":
		where = append(where, `o.status IN ('placed','matched','picked_up','weight_dispute_pending','in_transit')`)
	case "done":
		where = append(where, `o.status IN ('delivered','paid','closed')`)
	case "cancelled":
		where = append(where, `o.status='cancelled'`)
	case "":
	default:
		where = append(where, fmt.Sprintf(`o.status::text=$%d`, n))
		args = append(args, status)
		n++
	}
	if tier != "" {
		where = append(where, fmt.Sprintf(`o.tier::text=$%d`, n))
		args = append(args, tier)
		n++
	}
	args = append(args, limit)
	query := `SELECT ` + adminOrderSelect + `
		FROM orders o
		JOIN users cu ON cu.id=o.customer_id
		LEFT JOIN users co ON co.id=o.courier_id
		WHERE ` + strings.Join(where, " AND ") + `
		ORDER BY o.created_at DESC LIMIT $` + fmt.Sprintf("%d", n)
	rows, err := pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []AdminOrder{}
	for rows.Next() {
		o, err := scanAdminOrder(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, o)
	}
	return out, nil
}

func GetAdminOrder(ctx context.Context, pool *pgxpool.Pool, id string) (*AdminOrder, error) {
	o, err := scanAdminOrder(pool.QueryRow(ctx, `SELECT `+adminOrderSelect+`
		FROM orders o
		JOIN users cu ON cu.id=o.customer_id
		LEFT JOIN users co ON co.id=o.courier_id
		WHERE o.id::text=$1 OR o.order_number=$1`, id))
	if err != nil {
		return nil, err
	}
	msgs, merr := ListOrderMessages(ctx, pool, o.ID)
	if merr != nil {
		return nil, merr
	}
	o.Messages = msgs
	o.MessageCount = len(msgs)
	return &o, nil
}

func ListAdminChats(ctx context.Context, pool *pgxpool.Pool) ([]AdminChatThread, error) {
	rows, err := pool.Query(ctx, `
		SELECT o.id::text, o.order_number,
		       COALESCE(NULLIF(cu.full_name, ''), cu.phone),
		       COALESCE(NULLIF(co.full_name, ''), COALESCE(co.phone, '—')),
		       last.message, last.sender_role, last.created_at,
		       last.n, o.status::text
		FROM (
		  SELECT DISTINCT ON (order_id)
		         order_id, message, sender_role, created_at,
		         COUNT(*) OVER (PARTITION BY order_id)::int AS n
		  FROM order_messages
		  ORDER BY order_id, created_at DESC
		) last
		JOIN orders o ON o.id = last.order_id
		JOIN users cu ON cu.id = o.customer_id
		LEFT JOIN users co ON co.id = o.courier_id
		ORDER BY last.created_at DESC
		LIMIT 80`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []AdminChatThread{}
	for rows.Next() {
		var t AdminChatThread
		if err := rows.Scan(&t.OrderID, &t.OrderNumber, &t.CustomerName, &t.CourierName,
			&t.LastMessage, &t.LastRole, &t.LastAt, &t.MessageCount, &t.Status); err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, rows.Err()
}

func AdminCancelOrder(ctx context.Context, pool *pgxpool.Pool, id, reason string) error {
	return CancelOpenOrder(ctx, pool, id, reason)
}

type AdminCourier struct {
	UserID     string    `json:"userId"`
	FullName   string    `json:"fullName"`
	Phone      string    `json:"phone"`
	Tier       string    `json:"tier"`
	KycStatus  string    `json:"kycStatus"`
	IsOnline   bool      `json:"isOnline"`
	Rating     *float64  `json:"rating"`
	TotalTrips int       `json:"totalTrips"`
	Earnings   int       `json:"earnings"`
	NationalID *string   `json:"nationalIdNumber,omitempty"`
	CreatedAt  time.Time `json:"createdAt"`
}

func ListAdminCouriers(ctx context.Context, pool *pgxpool.Pool, q, online, tier string) ([]AdminCourier, error) {
	args := []any{}
	where := []string{"true"}
	n := 1
	if q != "" {
		where = append(where, fmt.Sprintf(`(u.phone ILIKE $%d OR u.full_name ILIKE $%d)`, n, n))
		args = append(args, "%"+q+"%")
		n++
	}
	if online == "online" {
		where = append(where, `cp.is_online AND cp.last_seen_at > now() - interval '`+PresenceWindow+`'`)
	} else if online == "offline" {
		where = append(where, `NOT (cp.is_online AND cp.last_seen_at > now() - interval '`+PresenceWindow+`')`)
	}
	if tier != "" {
		where = append(where, fmt.Sprintf(`cp.tier::text=$%d`, n))
		args = append(args, tier)
		n++
	}
	rows, err := pool.Query(ctx, `
		SELECT cp.user_id, COALESCE(NULLIF(u.full_name, ''), u.phone), u.phone, cp.tier::text, cp.kyc_status::text,
		       (cp.is_online AND cp.last_seen_at > now() - interval '`+PresenceWindow+`'),
		       cp.rating, cp.total_trips,
		       COALESCE((SELECT SUM(COALESCE(courier_payout, quoted_price))::int FROM orders o
		                 WHERE o.courier_id=cp.user_id AND o.status IN ('delivered','paid','closed')), 0),
		       cp.national_id_number, cp.created_at
		FROM courier_profiles cp
		JOIN users u ON u.id=cp.user_id
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY cp.created_at DESC`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []AdminCourier{}
	for rows.Next() {
		var c AdminCourier
		if err := rows.Scan(&c.UserID, &c.FullName, &c.Phone, &c.Tier, &c.KycStatus, &c.IsOnline, &c.Rating, &c.TotalTrips, &c.Earnings, &c.NationalID, &c.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, nil
}

type AdminCourierDetail struct {
	AdminCourier
	SelfiePhotoURL     string     `json:"selfiePhotoUrl"`
	NationalIDPhotoURL string     `json:"nationalIdPhotoUrl"`
	VehiclePhotoURL    *string    `json:"vehiclePhotoUrl,omitempty"`
	RejectionReason    *string    `json:"rejectionReason,omitempty"`
	Vehicles           []*Vehicle `json:"vehicles"`
}

func GetAdminCourier(ctx context.Context, pool *pgxpool.Pool, userID string) (*AdminCourierDetail, error) {
	d := &AdminCourierDetail{Vehicles: []*Vehicle{}}
	err := pool.QueryRow(ctx, `
		SELECT cp.user_id, COALESCE(NULLIF(u.full_name, ''), u.phone), u.phone, cp.tier::text, cp.kyc_status::text,
		       (cp.is_online AND cp.last_seen_at > now() - interval '`+PresenceWindow+`'),
		       cp.rating, cp.total_trips,
		       COALESCE((SELECT SUM(COALESCE(courier_payout, quoted_price))::int FROM orders o
		                 WHERE o.courier_id=cp.user_id AND o.status IN ('delivered','paid','closed')), 0),
		       cp.national_id_number, cp.created_at,
		       COALESCE(cp.selfie_photo_url, ''), COALESCE(cp.national_id_photo_url, ''),
		       cp.vehicle_photo_url, cp.rejection_reason
		FROM courier_profiles cp JOIN users u ON u.id=cp.user_id
		WHERE cp.user_id=$1`, userID).Scan(
		&d.UserID, &d.FullName, &d.Phone, &d.Tier, &d.KycStatus, &d.IsOnline, &d.Rating, &d.TotalTrips, &d.Earnings,
		&d.NationalID, &d.CreatedAt, &d.SelfiePhotoURL, &d.NationalIDPhotoURL, &d.VehiclePhotoURL, &d.RejectionReason)
	if err != nil {
		return nil, err
	}
	vs, err := ListVehicles(ctx, pool, userID)
	if err != nil {
		return nil, err
	}
	d.Vehicles = vs
	return d, nil
}

type AdminCustomer struct {
	ID         string    `json:"id"`
	FullName   string    `json:"fullName"`
	Phone      string    `json:"phone"`
	OrderCount int       `json:"orderCount"`
	Spent      int       `json:"spent"`
	CreatedAt  time.Time `json:"createdAt"`
}

func ListAdminCustomers(ctx context.Context, pool *pgxpool.Pool, q string) ([]AdminCustomer, error) {
	args := []any{}
	where := `u.role IN ('customer','admin')`
	if q != "" {
		where += ` AND (u.phone ILIKE $1 OR u.full_name ILIKE $1)`
		args = append(args, "%"+q+"%")
	}
	rows, err := pool.Query(ctx, `
		SELECT u.id, COALESCE(NULLIF(u.full_name, ''), u.phone), u.phone,
		       (SELECT count(*) FROM orders o WHERE o.customer_id=u.id)::int,
		       COALESCE((SELECT SUM(COALESCE(final_price, quoted_price))::int FROM orders o
		                 WHERE o.customer_id=u.id AND o.status <> 'cancelled'), 0),
		       u.created_at
		FROM users u
		WHERE `+where+`
		ORDER BY u.created_at DESC LIMIT 200`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []AdminCustomer{}
	for rows.Next() {
		var c AdminCustomer
		if err := rows.Scan(&c.ID, &c.FullName, &c.Phone, &c.OrderCount, &c.Spent, &c.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, nil
}

type AdminUser struct {
	ID        string    `json:"id"`
	FullName  string    `json:"fullName"`
	Phone     string    `json:"phone"`
	Role      string    `json:"role"`
	IsActive  bool      `json:"isActive"`
	CreatedAt time.Time `json:"createdAt"`
}

func ListAdminUsers(ctx context.Context, pool *pgxpool.Pool, role string) ([]AdminUser, error) {
	args := []any{}
	where := "true"
	if role != "" {
		where = "u.role::text=$1"
		args = append(args, role)
	}
	rows, err := pool.Query(ctx, `
		SELECT u.id, COALESCE(NULLIF(u.full_name, ''), u.phone), u.phone, u.role::text, u.is_active, u.created_at
		FROM users u WHERE `+where+` ORDER BY u.created_at DESC LIMIT 200`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []AdminUser{}
	for rows.Next() {
		var u AdminUser
		if err := rows.Scan(&u.ID, &u.FullName, &u.Phone, &u.Role, &u.IsActive, &u.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, u)
	}
	return out, nil
}

type AdminPayment struct {
	ID           string    `json:"id"`
	Ref          string    `json:"ref"`
	Method       string    `json:"method"`
	Amount       int       `json:"amount"`
	Status       string    `json:"status"`
	CustomerName string    `json:"customerName"`
	CourierName  string    `json:"courierName"`
	OrderNumber  string    `json:"orderNumber"`
	OrderID      string    `json:"orderId"`
	CreatedAt    time.Time `json:"createdAt"`
}

func ListAdminPayments(ctx context.Context, pool *pgxpool.Pool) ([]AdminPayment, error) {
	rows, err := pool.Query(ctx, `
		SELECT * FROM (
			SELECT p.id::text, COALESCE(p.ref_id, p.authority), 'online', p.amount,
			       p.status, COALESCE(NULLIF(cu.full_name, ''), cu.phone),
			       COALESCE(NULLIF(co.full_name, ''), COALESCE(co.phone, '—')),
			       o.order_number, o.id::text, p.created_at
			FROM payments p
			JOIN orders o ON o.id=p.order_id
			JOIN users cu ON cu.id=o.customer_id
			LEFT JOIN users co ON co.id=o.courier_id
			UNION ALL
			SELECT o.id::text, COALESCE(o.payment_ref_id, o.order_number), COALESCE(o.payment_method::text, 'cash'),
			       COALESCE(o.final_price, o.quoted_price)::int, o.payment_status::text,
			       COALESCE(NULLIF(cu.full_name, ''), cu.phone),
			       COALESCE(NULLIF(co.full_name, ''), COALESCE(co.phone, '—')),
			       o.order_number, o.id::text, o.created_at
			FROM orders o
			JOIN users cu ON cu.id=o.customer_id
			LEFT JOIN users co ON co.id=o.courier_id
			WHERE o.payment_method IS DISTINCT FROM 'online'
			  AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id=o.id)
		) x ORDER BY created_at DESC LIMIT 150`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []AdminPayment{}
	for rows.Next() {
		var p AdminPayment
		if err := rows.Scan(&p.ID, &p.Ref, &p.Method, &p.Amount, &p.Status, &p.CustomerName, &p.CourierName, &p.OrderNumber, &p.OrderID, &p.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, nil
}

type AdminWallet struct {
	UserID    string    `json:"userId"`
	FullName  string    `json:"fullName"`
	Phone     string    `json:"phone"`
	Balance   int       `json:"balance"`
	TxnCount  int       `json:"txnCount"`
	WalletID  string    `json:"walletId"`
	CreatedAt time.Time `json:"createdAt"`
}

func ListAdminWallets(ctx context.Context, pool *pgxpool.Pool) ([]AdminWallet, error) {
	rows, err := pool.Query(ctx, `
		SELECT w.id, w.user_id, COALESCE(NULLIF(u.full_name, ''), u.phone), u.phone,
		       w.balance::int, (SELECT count(*) FROM wallet_transactions t WHERE t.wallet_id=w.id)::int, w.created_at
		FROM wallets w JOIN users u ON u.id=w.user_id
		ORDER BY w.balance DESC, w.created_at DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []AdminWallet{}
	for rows.Next() {
		var w AdminWallet
		if err := rows.Scan(&w.WalletID, &w.UserID, &w.FullName, &w.Phone, &w.Balance, &w.TxnCount, &w.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, w)
	}
	return out, nil
}

func ListAdminWalletTxns(ctx context.Context, pool *pgxpool.Pool, userID string) ([]types.Transaction, error) {
	id, _, err := GetWallet(ctx, pool, userID)
	if err != nil {
		return nil, err
	}
	return ListTransactions(ctx, pool, id, 80)
}

type AdminDispute struct {
	ID               string     `json:"id"`
	OrderID          string     `json:"orderId"`
	OrderNumber      string     `json:"orderNumber"`
	CustomerName     string     `json:"customerName"`
	OriginalWeightKg float64    `json:"originalWeightKg"`
	FlaggedWeightKg  float64    `json:"flaggedWeightKg"`
	OriginalPrice    int        `json:"originalPrice"`
	RevisedPrice     int        `json:"revisedPrice"`
	Decision         string     `json:"decision"`
	CreatedAt        time.Time  `json:"createdAt"`
	DecidedAt        *time.Time `json:"decidedAt,omitempty"`
}

func ListAdminDisputes(ctx context.Context, pool *pgxpool.Pool) ([]AdminDispute, error) {
	rows, err := pool.Query(ctx, `
		SELECT d.id, d.order_id, o.order_number, COALESCE(NULLIF(u.full_name, ''), u.phone),
		       d.original_weight_kg::float8, d.flagged_weight_kg::float8,
		       d.original_price::int, d.revised_price::int, d.customer_decision, d.created_at, d.decided_at
		FROM weight_disputes d
		JOIN orders o ON o.id=d.order_id
		JOIN users u ON u.id=o.customer_id
		ORDER BY d.created_at DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []AdminDispute{}
	for rows.Next() {
		var d AdminDispute
		if err := rows.Scan(&d.ID, &d.OrderID, &d.OrderNumber, &d.CustomerName, &d.OriginalWeightKg, &d.FlaggedWeightKg, &d.OriginalPrice, &d.RevisedPrice, &d.Decision, &d.CreatedAt, &d.DecidedAt); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, nil
}

func AdminResolveDispute(ctx context.Context, pool *pgxpool.Pool, disputeID, decision string) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var orderID string
	var revised int
	err = tx.QueryRow(ctx, `SELECT order_id, revised_price::int FROM weight_disputes WHERE id=$1 AND customer_decision='pending'`, disputeID).
		Scan(&orderID, &revised)
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE weight_disputes SET customer_decision=$1, decided_at=now() WHERE id=$2`, decision, disputeID); err != nil {
		return err
	}
	if decision == "accepted" {
		if _, err := tx.Exec(ctx, `UPDATE orders SET final_price=$1, updated_at=now() WHERE id=$2`, revised, orderID); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

type AdminTicket struct {
	ID        string          `json:"id"`
	Subject   string          `json:"subject"`
	Status    string          `json:"status"`
	Priority  string          `json:"priority"`
	Kind      string          `json:"kind"`
	Payload   json.RawMessage `json:"payload,omitempty"`
	UserName  string          `json:"userName"`
	UserPhone string          `json:"userPhone"`
	UserID    string          `json:"userId"`
	MsgCount  int             `json:"messageCount"`
	CreatedAt time.Time       `json:"createdAt"`
	UpdatedAt time.Time       `json:"updatedAt"`
}

func ListAdminTickets(ctx context.Context, pool *pgxpool.Pool, status string) ([]AdminTicket, error) {
	args := []any{}
	where := "true"
	if status != "" && status != "all" {
		where = "t.status::text=$1"
		args = append(args, status)
	}
	rows, err := pool.Query(ctx, `
		SELECT t.id, t.subject, t.status::text, t.priority, t.user_id,
		       COALESCE(NULLIF(u.full_name, ''), u.phone), u.phone,
		       (SELECT count(*) FROM ticket_messages m WHERE m.ticket_id=t.id)::int,
		       t.created_at, t.updated_at,
		       COALESCE(t.kind, 'support'), COALESCE(t.payload, '{}'::jsonb)
		FROM support_tickets t JOIN users u ON u.id=t.user_id
		WHERE `+where+`
		ORDER BY t.updated_at DESC`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []AdminTicket{}
	for rows.Next() {
		var t AdminTicket
		if err := rows.Scan(&t.ID, &t.Subject, &t.Status, &t.Priority, &t.UserID, &t.UserName, &t.UserPhone, &t.MsgCount, &t.CreatedAt, &t.UpdatedAt, &t.Kind, &t.Payload); err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, nil
}

func GetAdminTicket(ctx context.Context, pool *pgxpool.Pool, id string) (*AdminTicket, []map[string]any, error) {
	t := &AdminTicket{}
	err := pool.QueryRow(ctx, `
		SELECT t.id, t.subject, t.status::text, t.priority, t.user_id,
		       COALESCE(NULLIF(u.full_name, ''), u.phone), u.phone,
		       (SELECT count(*) FROM ticket_messages m WHERE m.ticket_id=t.id)::int,
		       t.created_at, t.updated_at,
		       COALESCE(t.kind, 'support'), COALESCE(t.payload, '{}'::jsonb)
		FROM support_tickets t JOIN users u ON u.id=t.user_id WHERE t.id=$1`, id).
		Scan(&t.ID, &t.Subject, &t.Status, &t.Priority, &t.UserID, &t.UserName, &t.UserPhone, &t.MsgCount, &t.CreatedAt, &t.UpdatedAt, &t.Kind, &t.Payload)
	if err != nil {
		return nil, nil, err
	}
	rows, err := pool.Query(ctx, `
		SELECT m.id, m.sender_role, m.message, m.created_at, COALESCE(NULLIF(u.full_name, ''), u.phone)
		FROM ticket_messages m JOIN users u ON u.id=m.sender_id
		WHERE m.ticket_id=$1 ORDER BY m.created_at`, id)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()
	msgs := []map[string]any{}
	for rows.Next() {
		var mid, role, msg, name string
		var at time.Time
		if err := rows.Scan(&mid, &role, &msg, &at, &name); err != nil {
			return nil, nil, err
		}
		msgs = append(msgs, map[string]any{"id": mid, "role": role, "message": msg, "createdAt": at, "senderName": name})
	}
	return t, msgs, nil
}

func ListActivePricing(ctx context.Context, pool *pgxpool.Pool) ([]types.PricingRule, error) {
	rows, err := pool.Query(ctx, `SELECT id, tier::text, base_fee::int, per_km_rate::int, min_fee::int,
		weight_surcharge_threshold::float8, weight_surcharge_per_kg::int, effective_date, is_active, set_by_admin_id, created_at
		FROM pricing_rules WHERE is_active=true ORDER BY tier`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []types.PricingRule{}
	for rows.Next() {
		var r types.PricingRule
		if err := rows.Scan(&r.ID, &r.Tier, &r.BaseFee, &r.PerKmRate, &r.MinFee,
			&r.WeightSurchargeThreshold, &r.WeightSurchargePerKg, &r.EffectiveDate, &r.IsActive, &r.SetByAdminID, &r.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, nil
}

func ListActiveCommissions(ctx context.Context, pool *pgxpool.Pool) ([]types.CommissionRule, error) {
	rows, err := pool.Query(ctx, `SELECT id, tier::text, commission_type::text, commission_value::int, effective_date, is_active, set_by_admin_id, created_at
		FROM commission_rules WHERE is_active=true ORDER BY tier`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []types.CommissionRule{}
	for rows.Next() {
		var r types.CommissionRule
		if err := rows.Scan(&r.ID, &r.Tier, &r.CommissionType, &r.CommissionValue, &r.EffectiveDate, &r.IsActive, &r.SetByAdminID, &r.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, nil
}

func ListAdminNotifications(ctx context.Context, pool *pgxpool.Pool) ([]types.Notification, error) {
	rows, err := pool.Query(ctx, `SELECT id, category::text, target_audience::text, title, message, sent_by, sent_at
		FROM notifications ORDER BY sent_at DESC LIMIT 80`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []types.Notification{}
	for rows.Next() {
		var n types.Notification
		if err := rows.Scan(&n.ID, &n.Category, &n.TargetAudience, &n.Title, &n.Message, &n.SentBy, &n.SentAt); err != nil {
			return nil, err
		}
		out = append(out, n)
	}
	return out, nil
}

func BroadcastNotification(ctx context.Context, pool *pgxpool.Pool, category, audience, title, message, sentBy string) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var id string
	if err := tx.QueryRow(ctx, `INSERT INTO notifications (category, target_audience, title, message, sent_by)
		VALUES ($1,$2,$3,$4,$5) RETURNING id`, category, audience, title, message, sentBy).Scan(&id); err != nil {
		return err
	}
	roleFilter := ""
	switch audience {
	case "customers":
		roleFilter = `role='customer'`
	case "couriers":
		roleFilter = `role='courier'`
	default:
		roleFilter = `role IN ('customer','courier')`
	}
	if _, err := tx.Exec(ctx, `INSERT INTO user_notifications (notification_id, user_id)
		SELECT $1, id FROM users WHERE `+roleFilter, id); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func ListTermsVersions(ctx context.Context, pool *pgxpool.Pool) ([]types.TermsVersion, error) {
	rows, err := pool.Query(ctx, `SELECT id, role::text, version, content, is_published, published_at, created_by, created_at
		FROM terms_versions ORDER BY created_at DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []types.TermsVersion{}
	for rows.Next() {
		var t types.TermsVersion
		if err := rows.Scan(&t.ID, &t.Role, &t.Version, &t.Content, &t.IsPublished, &t.PublishedAt, &t.CreatedBy, &t.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, nil
}

func PublishTermsVersion(ctx context.Context, pool *pgxpool.Pool, role, version, content, adminID string) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `UPDATE terms_versions SET is_published=false WHERE role=$1`, role); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `INSERT INTO terms_versions (role, version, content, is_published, published_at, created_by)
		VALUES ($1,$2,$3,true,now(),$4)`, role, version, content, adminID); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func GetSettings(ctx context.Context, pool *pgxpool.Pool) (map[string]string, error) {
	rows, err := pool.Query(ctx, `SELECT key, value FROM app_settings`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]string{}
	for rows.Next() {
		var k, v string
		if err := rows.Scan(&k, &v); err != nil {
			return nil, err
		}
		out[k] = v
	}
	return out, nil
}

func GetSetting(ctx context.Context, pool *pgxpool.Pool, key string) (string, error) {
	var v string
	err := pool.QueryRow(ctx, `SELECT value FROM app_settings WHERE key=$1`, key).Scan(&v)
	return v, err
}

func SetSetting(ctx context.Context, pool *pgxpool.Pool, key, value string) error {
	_, err := pool.Exec(ctx, `INSERT INTO app_settings (key, value, updated_at) VALUES ($1,$2,now())
		ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()`, key, value)
	return err
}
