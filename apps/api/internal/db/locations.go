package db

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

type LocationInput struct {
	CourierID  string
	OrderID    *string
	Lat        float64
	Lng        float64
	Heading    *float64
	Speed      *float64
	Accuracy   *float64
	Battery    *int
}

func InsertLocation(ctx context.Context, pool *pgxpool.Pool, l LocationInput) error {
	_, err := pool.Exec(ctx,
		`INSERT INTO courier_locations (courier_id, order_id, lat, lng, heading, speed, accuracy, battery_level)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
		l.CourierID, l.OrderID, l.Lat, l.Lng, l.Heading, l.Speed, l.Accuracy, l.Battery)
	return err
}

func GetLocationHistory(ctx context.Context, pool *pgxpool.Pool, orderID string, since time.Time) ([]LocationInput, error) {
	rows, err := pool.Query(ctx,
		`SELECT courier_id, order_id, lat, lng, heading, speed, accuracy, battery_level
		 FROM courier_locations WHERE order_id=$1 AND recorded_at>=$2 ORDER BY recorded_at ASC`,
		orderID, since)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var res []LocationInput
	for rows.Next() {
		var l LocationInput
		if err := rows.Scan(&l.CourierID, &l.OrderID, &l.Lat, &l.Lng, &l.Heading, &l.Speed, &l.Accuracy, &l.Battery); err != nil {
			return nil, err
		}
		res = append(res, l)
	}
	return res, nil
}

func GetLatestLocationForOrder(ctx context.Context, pool *pgxpool.Pool, orderID string) (string, error) {
	var cid string
	var lat, lng float64
	var recordedAt time.Time
	err := pool.QueryRow(ctx,
		`SELECT courier_id, lat, lng, recorded_at FROM courier_locations WHERE order_id=$1 ORDER BY recorded_at DESC LIMIT 1`,
		orderID).Scan(&cid, &lat, &lng, &recordedAt)
	if err != nil {
		return "", err
	}
	return fmt.Sprintf(`{"courierId":"%s","lat":%f,"lng":%f,"time":"%s"}`, cid, lat, lng, recordedAt.Format(time.RFC3339)), nil
}
