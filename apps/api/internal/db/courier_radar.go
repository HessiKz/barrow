package db

import (
	"context"
	"errors"
	"time"

	"github.com/barrow/api/internal/types"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type RadarPlace struct {
	Label string  `json:"label"`
	Lat   float64 `json:"lat"`
	Lng   float64 `json:"lng"`
}

type CourierPreferences struct {
	RadiusM    int         `json:"radiusM"`
	PrefOrigin *RadarPlace `json:"prefOrigin"`
	PrefDest   *RadarPlace `json:"prefDest"`
	UpdatedAt  *time.Time  `json:"updatedAt,omitempty"`
}

const DefaultRadiusM = 3000

func GetCourierPreferences(ctx context.Context, pool *pgxpool.Pool, userID string) (*CourierPreferences, error) {
	p := &CourierPreferences{RadiusM: DefaultRadiusM}
	var oLabel, dLabel *string
	var oLat, oLng, dLat, dLng *float64
	var updated time.Time
	err := pool.QueryRow(ctx, `
		SELECT radius_m, pref_origin_label, pref_origin_lat, pref_origin_lng,
		       pref_dest_label, pref_dest_lat, pref_dest_lng, updated_at
		FROM courier_preferences WHERE user_id=$1`, userID).
		Scan(&p.RadiusM, &oLabel, &oLat, &oLng, &dLabel, &dLat, &dLng, &updated)
	if errors.Is(err, pgx.ErrNoRows) {
		return p, nil
	}
	if err != nil {
		return nil, err
	}
	p.UpdatedAt = &updated
	if oLat != nil && oLng != nil {
		p.PrefOrigin = &RadarPlace{Label: deref(oLabel), Lat: *oLat, Lng: *oLng}
	}
	if dLat != nil && dLng != nil {
		p.PrefDest = &RadarPlace{Label: deref(dLabel), Lat: *dLat, Lng: *dLng}
	}
	return p, nil
}

func SaveCourierPreferences(ctx context.Context, pool *pgxpool.Pool, userID string, p *CourierPreferences) error {
	var oLabel, dLabel *string
	var oLat, oLng, dLat, dLng *float64
	if p.PrefOrigin != nil {
		oLabel, oLat, oLng = &p.PrefOrigin.Label, &p.PrefOrigin.Lat, &p.PrefOrigin.Lng
	}
	if p.PrefDest != nil {
		dLabel, dLat, dLng = &p.PrefDest.Label, &p.PrefDest.Lat, &p.PrefDest.Lng
	}
	_, err := pool.Exec(ctx, `
		INSERT INTO courier_preferences (user_id, radius_m, pref_origin_label, pref_origin_lat, pref_origin_lng,
		                                 pref_dest_label, pref_dest_lat, pref_dest_lng, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,now())
		ON CONFLICT (user_id) DO UPDATE SET
		  radius_m=EXCLUDED.radius_m,
		  pref_origin_label=EXCLUDED.pref_origin_label, pref_origin_lat=EXCLUDED.pref_origin_lat, pref_origin_lng=EXCLUDED.pref_origin_lng,
		  pref_dest_label=EXCLUDED.pref_dest_label, pref_dest_lat=EXCLUDED.pref_dest_lat, pref_dest_lng=EXCLUDED.pref_dest_lng,
		  updated_at=now()`,
		userID, p.RadiusM, oLabel, oLat, oLng, dLabel, dLat, dLng)
	return err
}

type RadarOrder struct {
	types.Order
	PickupDistanceM *int `json:"pickupDistanceM"`
	DestMatchM      *int `json:"destMatchM"`
}

// ListRadarOrders returns open orders whose pickup lies within radiusM of the search centre.
// The centre is the courier's preferred origin when set, otherwise their live position.
// With a preferred destination, orders heading there come first.
func ListRadarOrders(ctx context.Context, pool *pgxpool.Pool, tier string, center *RadarPlace, radiusM int, prefDest *RadarPlace) ([]RadarOrder, error) {
	var cLat, cLng, dLat, dLng *float64
	if center != nil {
		cLat, cLng = &center.Lat, &center.Lng
	}
	if prefDest != nil {
		dLat, dLng = &prefDest.Lat, &prefDest.Lng
	}
	rows, err := pool.Query(ctx, `
		WITH scored AS (
		  SELECT o.*,
		    CASE WHEN $2::float8 IS NULL THEN NULL ELSE
		      ST_Distance(ST_MakePoint(o.origin_lng, o.origin_lat)::geography, ST_MakePoint($3::float8, $2::float8)::geography)
		    END AS pickup_m,
		    CASE WHEN $5::float8 IS NULL THEN NULL ELSE
		      ST_Distance(ST_MakePoint(o.dest_lng, o.dest_lat)::geography, ST_MakePoint($6::float8, $5::float8)::geography)
		    END AS dest_m
		  FROM orders o
		  WHERE o.status='placed'
		)
		SELECT `+orderColumns+`, pickup_m::int, dest_m::int
		FROM scored
		WHERE pickup_m IS NULL OR pickup_m <= $4
		ORDER BY
		  CASE WHEN dest_m IS NULL THEN 0 WHEN dest_m <= 2000 THEN 0 ELSE 1 END,
		  CASE WHEN tier::text=$1::text THEN 0 ELSE 1 END,
		  pickup_m NULLS LAST,
		  created_at DESC
		LIMIT 50`,
		tier, cLat, cLng, radiusM, dLat, dLng)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []RadarOrder{}
	for rows.Next() {
		var ro RadarOrder
		o := &ro.Order
		if err := rows.Scan(&o.ID, &o.OrderNumber, &o.CustomerID, &o.CourierID, &o.Tier,
			&o.OriginAddress, &o.OriginLat, &o.OriginLng, &o.DestAddress, &o.DestLat, &o.DestLng,
			&o.WalkingDistanceM, &o.ParcelDescription, &o.DeclaredWeightKg, &o.QuotedPrice, &o.FinalPrice,
			&o.Status, &o.PaymentMethod, &o.PaymentStatus, &o.PaymentRefID, &o.PaidBy, &o.PricingRuleID, &o.CommissionRuleID,
			&o.CommissionAmount, &o.CourierPayout, &o.MatchedAt, &o.PickedUpAt, &o.DeliveredAt, &o.CancelledAt,
			&o.CancellationReason, &o.CreatedAt, &o.UpdatedAt, &o.RecipientName, &o.RecipientPhone,
			&ro.PickupDistanceM, &ro.DestMatchM); err != nil {
			return nil, err
		}
		out = append(out, ro)
	}
	return out, rows.Err()
}

// CourierPosition is the courier's last reported location, if any.
func CourierPosition(ctx context.Context, pool *pgxpool.Pool, userID string) (*RadarPlace, error) {
	var lat, lng *float64
	err := pool.QueryRow(ctx, `
		SELECT ST_Y(current_location::geometry), ST_X(current_location::geometry)
		FROM courier_profiles WHERE user_id=$1 AND current_location IS NOT NULL`, userID).Scan(&lat, &lng)
	if errors.Is(err, pgx.ErrNoRows) || lat == nil || lng == nil {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &RadarPlace{Label: "موقعیت فعلی", Lat: *lat, Lng: *lng}, nil
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}
