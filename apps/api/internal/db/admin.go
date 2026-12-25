package db

import (
	"context"
	"encoding/json"
	"time"

	"github.com/barrow/api/internal/types"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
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

	OrdersWithoutCourier int            `json:"ordersWithoutCourier"`
	PaymentsUnderCheck   int            `json:"paymentsUnderCheck"`
	OpenTicketsByKind    map[string]int `json:"openTicketsByKind"`

	IncompleteRegistrations int `json:"incompleteRegistrations"`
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
			(SELECT count(*) FROM `+profileUsers+` WHERE `+liveUser+` AND cp.is_online AND cp.last_seen_at > now() - interval '`+PresenceWindow+`'),
			(SELECT count(*) FROM `+profileUsers+` WHERE `+liveUser+`),
			(SELECT count(*) FROM users u WHERE `+liveUser+` AND role='customer' AND created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Tehran') AT TIME ZONE 'Asia/Tehran'),
			(SELECT count(*) FROM `+profileUsers+` WHERE `+liveUser+` AND `+pendingReview+`),
			(SELECT count(*) FROM `+profileUsers+` WHERE `+liveUser+` AND `+unfinished+`),
			(SELECT count(*) FROM support_tickets WHERE status IN ('open','answered')),
			(SELECT count(*) FROM weight_disputes WHERE customer_decision='pending')
	`).Scan(&out.OrdersToday, &out.RevenueToday, &out.OnlineCouriers, &out.TotalCouriers,
		&out.NewCustomers, &out.PendingKYC, &out.IncompleteRegistrations, &out.OpenTickets, &out.OpenDisputes)
	if err != nil {
		return nil, err
	}

	if err := pool.QueryRow(ctx, `SELECT
		(SELECT count(*) FROM orders WHERE status='placed' AND courier_id IS NULL),
		(SELECT count(*) FROM payments WHERE unknown_since IS NOT NULL)`).
		Scan(&out.OrdersWithoutCourier, &out.PaymentsUnderCheck); err != nil {
		return nil, err
	}
	out.OpenTicketsByKind = map[string]int{"support": 0, "phone_change": 0, "payout": 0, "refund": 0, "payment_check": 0}
	kinds, err := pool.Query(ctx, `SELECT COALESCE(kind,'support'), count(*)::int FROM support_tickets
		WHERE status <> 'closed' GROUP BY 1`)
	if err != nil {
		return nil, err
	}
	var kind string
	var count int
	if _, err := pgx.ForEachRow(kinds, []any{&kind, &count}, func() error {
		out.OpenTicketsByKind[kind] = count
		return nil
	}); err != nil {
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

	orders, _, err := ListAdminOrders(ctx, pool, ListParams{Limit: 8})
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
			SELECT COALESCE(NULLIF(u.full_name, ''), u.phone) || ' درخواست احراز فرستاد', cp.submitted_at
			  FROM `+profileUsers+`
			  WHERE `+liveUser+` AND `+pendingReview+`
			UNION ALL
			SELECT 'کاربر جدید ' || COALESCE(NULLIF(full_name, ''), phone), created_at FROM users u WHERE `+liveUser+`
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

// The rules every admin list and count shares.
const (
	// A soft-deleted account keeps its row under a placeholder phone.
	liveUser = `u.phone NOT LIKE 'd%'`
	// submittedKYC is db.Submitted in SQL.
	submittedKYC = `(cp.submitted_at IS NOT NULL OR cp.kyc_status <> 'pending')`
	// pendingReview is what waits for an admin.
	pendingReview = `cp.kyc_status='pending' AND cp.submitted_at IS NOT NULL`
	profileUsers  = `courier_profiles cp JOIN users u ON u.id=cp.user_id`
	// unfinished is a registration never sent. Admins get a bare courier profile
	// just by using the courier panel; that is not a registration.
	unfinished = `NOT ` + submittedKYC + ` AND u.role <> 'admin'`
)

const adminOrderFrom = `orders o
	JOIN users cu ON cu.id=o.customer_id
	LEFT JOIN users co ON co.id=o.courier_id`

func ListAdminOrders(ctx context.Context, pool *pgxpool.Pool, p ListParams) ([]AdminOrder, int, error) {
	l := &listQuery{cols: adminOrderSelect, from: adminOrderFrom, defaultSort: "createdAt", tie: "o.id", sorts: map[string]string{
		"createdAt": "o.created_at", "orderNumber": "o.order_number", "status": "o.status",
		"price": "COALESCE(o.final_price, o.quoted_price)",
	}}
	l.search(p.Q, "o.order_number", "cu.phone", "cu.full_name", "co.phone", "co.full_name")
	l.orderStatus(p, "o.status")
	l.equal(p, "tier", "o.tier::text")
	if p.Filters.Get("courier") == "none" {
		l.where = append(l.where, "o.courier_id IS NULL")
	}
	if v := p.Filters.Get("courierId"); v != "" {
		var id pgtype.UUID
		if err := id.Scan(v); err != nil {
			return nil, 0, BadParamError{"courierId"}
		}
		l.and("o.courier_id = ?", id)
	}
	out := []AdminOrder{}
	total, err := l.run(ctx, pool, p, "o.created_at", func(rows pgx.Rows) error {
		o, err := scanAdminOrder(rows)
		out = append(out, o)
		return err
	})
	return out, total, err
}

type AdminPaymentAttempt struct {
	ID            string     `json:"id"`
	Authority     string     `json:"authority"`
	RefID         *string    `json:"refId"`
	Amount        int        `json:"amount"`
	Status        string     `json:"status"`
	State         string     `json:"state"`
	CreatedAt     time.Time  `json:"createdAt"`
	VerifiedAt    *time.Time `json:"verifiedAt"`
	UnknownSince  *time.Time `json:"unknownSince"`
	CheckAttempts int        `json:"checkAttempts"`
	NextCheckAt   *time.Time `json:"nextCheckAt"`
}

// AdminOrderDetail is one order with its money. The pointers are sent as null
// until they are known.
type AdminOrderDetail struct {
	AdminOrder
	CommissionAmount *int                  `json:"commissionAmount"`
	CourierPayout    *int                  `json:"courierPayout"`
	PaidAmount       *int                  `json:"paidAmount"`
	CashCollected    *int                  `json:"cashCollected"`
	AmountDue        int                   `json:"amountDue"`
	Payments         []AdminPaymentAttempt `json:"payments"`
}

func GetAdminOrder(ctx context.Context, pool *pgxpool.Pool, id string) (*AdminOrderDetail, error) {
	o, err := scanAdminOrder(pool.QueryRow(ctx, `SELECT `+adminOrderSelect+` FROM `+adminOrderFrom+`
		WHERE o.id::text=$1 OR o.order_number=$1`, id))
	if err != nil {
		return nil, err
	}
	msgs, err := ListOrderMessages(ctx, pool, o.ID)
	if err != nil {
		return nil, err
	}
	o.Messages = msgs
	o.MessageCount = len(msgs)
	d := &AdminOrderDetail{AdminOrder: o, Payments: []AdminPaymentAttempt{}}
	full, err := GetOrder(ctx, pool, o.ID)
	if err != nil {
		return nil, err
	}
	d.AmountDue = AmountDue(full)
	if err := pool.QueryRow(ctx, `SELECT commission_amount::int, courier_payout::int, paid_amount, cash_collected
		FROM orders WHERE id=$1`, o.ID).Scan(&d.CommissionAmount, &d.CourierPayout, &d.PaidAmount, &d.CashCollected); err != nil {
		return nil, err
	}
	rows, err := pool.Query(ctx, `SELECT id::text, authority, ref_id, amount::int, status,
		CASE WHEN unknown_since IS NOT NULL AND next_check_at IS NULL THEN 'check_exhausted'
		     WHEN unknown_since IS NOT NULL THEN 'checking'
		     WHEN status='cancelled' AND verified_at IS NOT NULL THEN 'captured_extra'
		     ELSE status END,
		created_at, verified_at, unknown_since, check_attempts, next_check_at
		FROM payments WHERE order_id=$1 ORDER BY created_at DESC`, o.ID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var a AdminPaymentAttempt
		if err := rows.Scan(&a.ID, &a.Authority, &a.RefID, &a.Amount, &a.Status, &a.State,
			&a.CreatedAt, &a.VerifiedAt, &a.UnknownSince, &a.CheckAttempts, &a.NextCheckAt); err != nil {
			return nil, err
		}
		d.Payments = append(d.Payments, a)
	}
	return d, rows.Err()
}

func ListAdminChats(ctx context.Context, pool *pgxpool.Pool, p ListParams) ([]AdminChatThread, int, error) {
	l := &listQuery{
		cols: `o.id::text, o.order_number,
			COALESCE(NULLIF(cu.full_name, ''), cu.phone),
			COALESCE(NULLIF(co.full_name, ''), COALESCE(co.phone, '—')),
			last.message, last.sender_role, last.created_at, last.n, o.status::text`,
		from: `(SELECT DISTINCT ON (order_id) order_id, message, sender_role, created_at,
				COUNT(*) OVER (PARTITION BY order_id)::int AS n
			FROM order_messages ORDER BY order_id, created_at DESC) last
			JOIN orders o ON o.id = last.order_id
			JOIN users cu ON cu.id = o.customer_id
			LEFT JOIN users co ON co.id = o.courier_id`,
		defaultSort: "lastAt", tie: "o.id",
		sorts: map[string]string{"lastAt": "last.created_at", "messageCount": "last.n"},
	}
	l.search(p.Q, "o.order_number", "cu.phone", "cu.full_name", "co.phone", "co.full_name")
	l.orderStatus(p, "o.status")
	out := []AdminChatThread{}
	total, err := l.run(ctx, pool, p, "last.created_at", func(rows pgx.Rows) error {
		var t AdminChatThread
		err := rows.Scan(&t.OrderID, &t.OrderNumber, &t.CustomerName, &t.CourierName,
			&t.LastMessage, &t.LastRole, &t.LastAt, &t.MessageCount, &t.Status)
		out = append(out, t)
		return err
	})
	return out, total, err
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
	// Submitted is false while registration is unfinished; kycStatus is then
	// still "pending".
	Submitted   bool       `json:"submitted"`
	SubmittedAt *time.Time `json:"submittedAt,omitempty"`
}

// kycFilter is the status filter of the courier list and the review queue:
// "pending" is what waits for review and "incomplete" is unfinished.
func (l *listQuery) kycFilter(status string) {
	switch status {
	case "", "all":
	case "pending":
		l.where = append(l.where, pendingReview)
	case "incomplete":
		l.where = append(l.where, unfinished)
	default:
		l.and("cp.kyc_status::text = ?", status)
	}
}

// liveOnly leaves deleted accounts out unless deleted=include.
func (l *listQuery) liveOnly(p ListParams) {
	if p.Filters.Get("deleted") != "include" {
		l.where = append(l.where, liveUser)
	}
}

func ListAdminCouriers(ctx context.Context, pool *pgxpool.Pool, p ListParams) ([]AdminCourier, int, error) {
	online := `(cp.is_online AND cp.last_seen_at > now() - interval '` + PresenceWindow + `')`
	l := &listQuery{
		cols: `cp.user_id, COALESCE(NULLIF(u.full_name, ''), u.phone), u.phone, cp.tier::text, cp.kyc_status::text,
			COALESCE(` + online + `, false), cp.rating, cp.total_trips,
			COALESCE((SELECT SUM(COALESCE(courier_payout, quoted_price))::int FROM orders o
				WHERE o.courier_id=cp.user_id AND o.status IN ('delivered','paid','closed')), 0),
			cp.national_id_number, cp.created_at, ` + submittedKYC + `, cp.submitted_at`,
		from:        profileUsers,
		defaultSort: "createdAt", tie: "cp.user_id",
		sorts: map[string]string{"createdAt": "cp.created_at", "name": "2", "rating": "cp.rating",
			"totalTrips": "cp.total_trips", "earnings": "9"},
	}
	l.search(p.Q, "u.phone", "u.full_name")
	switch p.Filters.Get("online") {
	case "online":
		l.where = append(l.where, online)
	case "offline":
		l.where = append(l.where, "NOT COALESCE("+online+", false)")
	}
	l.equal(p, "tier", "cp.tier::text")
	l.kycFilter(p.Filters.Get("status"))
	l.liveOnly(p)
	out := []AdminCourier{}
	total, err := l.run(ctx, pool, p, "cp.created_at", func(rows pgx.Rows) error {
		var c AdminCourier
		err := rows.Scan(&c.UserID, &c.FullName, &c.Phone, &c.Tier, &c.KycStatus, &c.IsOnline, &c.Rating, &c.TotalTrips, &c.Earnings, &c.NationalID, &c.CreatedAt, &c.Submitted, &c.SubmittedAt)
		out = append(out, c)
		return err
	})
	return out, total, err
}

type AdminCourierDetail struct {
	AdminCourier
	SelfiePhotoURL     string     `json:"selfiePhotoUrl"`
	NationalIDPhotoURL string     `json:"nationalIdPhotoUrl"`
	VehiclePhotoURL    *string    `json:"vehiclePhotoUrl,omitempty"`
	RejectionReason    *string    `json:"rejectionReason,omitempty"`
	Vehicles           []*Vehicle `json:"vehicles"`

	NationalIDBackURL    string `json:"nationalIdBackUrl"`
	BirthCertPhotoURL    string `json:"birthCertPhotoUrl"`
	LivenessVideoURL     string `json:"livenessVideoUrl"`
	RegistrationComplete bool   `json:"registrationComplete"`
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
		       COALESCE(NULLIF(cp.selfie_photo_url, 'draft'), ''), COALESCE(NULLIF(cp.national_id_photo_url, 'draft'), ''),
		       cp.vehicle_photo_url, cp.rejection_reason,
		       COALESCE(cp.national_id_back_url, ''), COALESCE(cp.birth_cert_photo_url, ''),
		       COALESCE(cp.liveness_video_url, ''), `+submittedKYC+`, cp.submitted_at
		FROM courier_profiles cp JOIN users u ON u.id=cp.user_id
		WHERE cp.user_id=$1`, userID).Scan(
		&d.UserID, &d.FullName, &d.Phone, &d.Tier, &d.KycStatus, &d.IsOnline, &d.Rating, &d.TotalTrips, &d.Earnings,
		&d.NationalID, &d.CreatedAt, &d.SelfiePhotoURL, &d.NationalIDPhotoURL, &d.VehiclePhotoURL, &d.RejectionReason,
		&d.NationalIDBackURL, &d.BirthCertPhotoURL, &d.LivenessVideoURL, &d.Submitted, &d.SubmittedAt)
	if err != nil {
		return nil, err
	}
	d.RegistrationComplete = CourierDocsComplete(&types.CourierProfile{
		Tier: d.Tier, NationalIDPhotoURL: d.NationalIDPhotoURL, NationalIDBackURL: &d.NationalIDBackURL,
		BirthCertPhotoURL: &d.BirthCertPhotoURL, SelfiePhotoURL: d.SelfiePhotoURL,
		LivenessVideoURL: &d.LivenessVideoURL, VehiclePhotoURL: d.VehiclePhotoURL,
	})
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

func ListAdminCustomers(ctx context.Context, pool *pgxpool.Pool, p ListParams) ([]AdminCustomer, int, error) {
	l := &listQuery{
		cols: `u.id, COALESCE(NULLIF(u.full_name, ''), u.phone), u.phone,
			(SELECT count(*) FROM orders o WHERE o.customer_id=u.id)::int,
			COALESCE((SELECT SUM(COALESCE(final_price, quoted_price))::int FROM orders o
				WHERE o.customer_id=u.id AND o.status <> 'cancelled'), 0),
			u.created_at`,
		from: "users u", where: []string{"u.role = 'customer'"}, defaultSort: "createdAt", tie: "u.id",
		sorts: map[string]string{"createdAt": "u.created_at", "name": "2", "orderCount": "4", "spent": "5"},
	}
	l.search(p.Q, "u.phone", "u.full_name")
	l.liveOnly(p)
	out := []AdminCustomer{}
	total, err := l.run(ctx, pool, p, "u.created_at", func(rows pgx.Rows) error {
		var c AdminCustomer
		err := rows.Scan(&c.ID, &c.FullName, &c.Phone, &c.OrderCount, &c.Spent, &c.CreatedAt)
		out = append(out, c)
		return err
	})
	return out, total, err
}

type AdminUser struct {
	ID        string    `json:"id"`
	FullName  string    `json:"fullName"`
	Phone     string    `json:"phone"`
	Role      string    `json:"role"`
	IsActive  bool      `json:"isActive"`
	CreatedAt time.Time `json:"createdAt"`
}

func ListAdminUsers(ctx context.Context, pool *pgxpool.Pool, p ListParams) ([]AdminUser, int, error) {
	l := &listQuery{
		cols: "u.id, COALESCE(NULLIF(u.full_name, ''), u.phone), u.phone, u.role::text, u.is_active, u.created_at",
		from: "users u", defaultSort: "createdAt", tie: "u.id",
		sorts: map[string]string{"createdAt": "u.created_at", "name": "2", "role": "u.role"},
	}
	l.search(p.Q, "u.phone", "u.full_name")
	l.equal(p, "role", "u.role::text")
	l.liveOnly(p)
	switch p.Filters.Get("status") {
	case "":
	case "active":
		l.where = append(l.where, "u.is_active")
	case "inactive":
		l.where = append(l.where, "NOT u.is_active")
	default:
		l.where = append(l.where, "false")
	}
	out := []AdminUser{}
	total, err := l.run(ctx, pool, p, "u.created_at", func(rows pgx.Rows) error {
		var u AdminUser
		err := rows.Scan(&u.ID, &u.FullName, &u.Phone, &u.Role, &u.IsActive, &u.CreatedAt)
		out = append(out, u)
		return err
	})
	return out, total, err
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
	Checking     bool      `json:"checking"`
}

// Gateway payments, plus orders paid (or to be paid) without one.
const adminPaymentsFrom = `(
	SELECT p.id::text AS id, COALESCE(p.ref_id, p.authority) AS ref, 'online' AS method, p.amount::int AS amount,
	       p.status::text AS status, COALESCE(NULLIF(cu.full_name, ''), cu.phone) AS customer,
	       COALESCE(NULLIF(co.full_name, ''), COALESCE(co.phone, '—')) AS courier,
	       o.order_number, o.id::text AS order_id, p.created_at, p.unknown_since IS NOT NULL AS checking,
	       cu.phone AS customer_phone
	FROM payments p
	JOIN orders o ON o.id=p.order_id
	JOIN users cu ON cu.id=o.customer_id
	LEFT JOIN users co ON co.id=o.courier_id
	UNION ALL
	SELECT o.id::text, COALESCE(o.payment_ref_id, o.order_number), COALESCE(o.payment_method::text, 'cash'),
	       COALESCE(o.final_price, o.quoted_price)::int, o.payment_status::text,
	       COALESCE(NULLIF(cu.full_name, ''), cu.phone),
	       COALESCE(NULLIF(co.full_name, ''), COALESCE(co.phone, '—')),
	       o.order_number, o.id::text, o.created_at, false, cu.phone
	FROM orders o
	JOIN users cu ON cu.id=o.customer_id
	LEFT JOIN users co ON co.id=o.courier_id
	WHERE o.payment_method IS DISTINCT FROM 'online'
	  AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id=o.id)
) x`

func ListAdminPayments(ctx context.Context, pool *pgxpool.Pool, p ListParams) ([]AdminPayment, int, error) {
	l := &listQuery{
		cols: "id, ref, method, amount, status, customer, courier, order_number, order_id, created_at, checking",
		from: adminPaymentsFrom, defaultSort: "createdAt", tie: "id",
		sorts: map[string]string{"createdAt": "created_at", "amount": "amount", "status": "status"},
	}
	l.search(p.Q, "ref", "order_number", "customer", "customer_phone")
	l.equal(p, "status", "status")
	l.equal(p, "method", "method")
	if p.Filters.Get("check") == "pending" {
		l.where = append(l.where, "checking")
	}
	out := []AdminPayment{}
	total, err := l.run(ctx, pool, p, "created_at", func(rows pgx.Rows) error {
		var a AdminPayment
		err := rows.Scan(&a.ID, &a.Ref, &a.Method, &a.Amount, &a.Status, &a.CustomerName, &a.CourierName, &a.OrderNumber, &a.OrderID, &a.CreatedAt, &a.Checking)
		out = append(out, a)
		return err
	})
	return out, total, err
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

func ListAdminWallets(ctx context.Context, pool *pgxpool.Pool, p ListParams) ([]AdminWallet, int, error) {
	l := &listQuery{
		cols: `w.id, w.user_id, COALESCE(NULLIF(u.full_name, ''), u.phone), u.phone, w.balance::int,
			(SELECT count(*) FROM wallet_transactions t WHERE t.wallet_id=w.id)::int, w.created_at`,
		from: "wallets w JOIN users u ON u.id=w.user_id", defaultSort: "balance", tie: "w.created_at",
		sorts: map[string]string{"balance": "w.balance", "createdAt": "w.created_at", "name": "3", "txnCount": "6"},
	}
	l.search(p.Q, "u.phone", "u.full_name")
	out := []AdminWallet{}
	total, err := l.run(ctx, pool, p, "w.created_at", func(rows pgx.Rows) error {
		var w AdminWallet
		err := rows.Scan(&w.WalletID, &w.UserID, &w.FullName, &w.Phone, &w.Balance, &w.TxnCount, &w.CreatedAt)
		out = append(out, w)
		return err
	})
	return out, total, err
}

func ListAdminWalletTxns(ctx context.Context, pool *pgxpool.Pool, userID string, p ListParams) ([]types.Transaction, int, error) {
	id, _, err := GetWallet(ctx, pool, userID)
	if err != nil {
		return nil, 0, err
	}
	l := &listQuery{
		cols: "id, wallet_id, type, amount, description, reference_id, created_at",
		from: "wallet_transactions", defaultSort: "createdAt", tie: "id",
		sorts: map[string]string{"createdAt": "created_at", "amount": "amount"},
	}
	l.and("wallet_id = ?", id)
	l.search(p.Q, "description", "reference_id")
	l.equal(p, "type", "type")
	out := []types.Transaction{}
	total, err := l.run(ctx, pool, p, "created_at", func(rows pgx.Rows) error {
		var t types.Transaction
		err := rows.Scan(&t.ID, &t.WalletID, &t.Type, &t.Amount, &t.Description, &t.ReferenceID, &t.CreatedAt)
		out = append(out, t)
		return err
	})
	return out, total, err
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

func ListAdminDisputes(ctx context.Context, pool *pgxpool.Pool, p ListParams) ([]AdminDispute, int, error) {
	l := &listQuery{
		cols: `d.id, d.order_id, o.order_number, COALESCE(NULLIF(u.full_name, ''), u.phone),
			d.original_weight_kg::float8, d.flagged_weight_kg::float8,
			d.original_price::int, d.revised_price::int, d.customer_decision, d.created_at, d.decided_at`,
		from: `weight_disputes d JOIN orders o ON o.id=d.order_id JOIN users u ON u.id=o.customer_id
			LEFT JOIN users co ON co.id=o.courier_id`,
		defaultSort: "createdAt", tie: "d.id",
		sorts: map[string]string{"createdAt": "d.created_at", "revisedPrice": "d.revised_price", "status": "d.customer_decision"},
	}
	l.search(p.Q, "o.order_number", "u.phone", "u.full_name", "co.phone", "co.full_name")
	l.equal(p, "status", "d.customer_decision")
	l.equal(p, "tier", "o.tier::text")
	out := []AdminDispute{}
	total, err := l.run(ctx, pool, p, "d.created_at", func(rows pgx.Rows) error {
		var d AdminDispute
		err := rows.Scan(&d.ID, &d.OrderID, &d.OrderNumber, &d.CustomerName, &d.OriginalWeightKg, &d.FlaggedWeightKg, &d.OriginalPrice, &d.RevisedPrice, &d.Decision, &d.CreatedAt, &d.DecidedAt)
		out = append(out, d)
		return err
	})
	return out, total, err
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

func ListAdminTickets(ctx context.Context, pool *pgxpool.Pool, p ListParams) ([]AdminTicket, int, error) {
	l := &listQuery{
		cols: `t.id, t.subject, t.status::text, t.priority, t.user_id,
			COALESCE(NULLIF(u.full_name, ''), u.phone), u.phone,
			(SELECT count(*) FROM ticket_messages m WHERE m.ticket_id=t.id)::int,
			t.created_at, t.updated_at, COALESCE(t.kind, 'support'), COALESCE(t.payload, '{}'::jsonb)`,
		from: "support_tickets t JOIN users u ON u.id=t.user_id", defaultSort: "updatedAt", tie: "t.id",
		sorts: map[string]string{"updatedAt": "t.updated_at", "createdAt": "t.created_at", "status": "t.status"},
	}
	l.search(p.Q, "t.subject", "u.phone", "u.full_name")
	l.equal(p, "status", "t.status::text")
	l.equal(p, "kind", "COALESCE(t.kind, 'support')")
	out := []AdminTicket{}
	total, err := l.run(ctx, pool, p, "t.created_at", func(rows pgx.Rows) error {
		var t AdminTicket
		err := rows.Scan(&t.ID, &t.Subject, &t.Status, &t.Priority, &t.UserID, &t.UserName, &t.UserPhone, &t.MsgCount, &t.CreatedAt, &t.UpdatedAt, &t.Kind, &t.Payload)
		out = append(out, t)
		return err
	})
	return out, total, err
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
	return out, rows.Err()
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
	return out, rows.Err()
}

func ListAdminNotifications(ctx context.Context, pool *pgxpool.Pool, p ListParams) ([]types.Notification, int, error) {
	l := &listQuery{
		cols: "id, category::text, target_audience::text, title, message, sent_by, sent_at",
		from: "notifications", defaultSort: "sentAt", tie: "id",
		sorts: map[string]string{"sentAt": "sent_at", "title": "title"},
	}
	l.search(p.Q, "title", "message")
	l.equal(p, "category", "category::text")
	l.equal(p, "audience", "target_audience::text")
	out := []types.Notification{}
	total, err := l.run(ctx, pool, p, "sent_at", func(rows pgx.Rows) error {
		var n types.Notification
		err := rows.Scan(&n.ID, &n.Category, &n.TargetAudience, &n.Title, &n.Message, &n.SentBy, &n.SentAt)
		out = append(out, n)
		return err
	})
	return out, total, err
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
	return out, rows.Err()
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
