package db

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrVehicleActive = errors.New("active vehicle cannot be removed")

// ErrVehiclePhotoNeeded refuses switching to another kind of vehicle that has no photo yet.
var ErrVehiclePhotoNeeded = errors.New("vehicle needs a photo")

type VehiclePhoto struct {
	ID        string    `json:"id"`
	URL       string    `json:"url"`
	CreatedAt time.Time `json:"createdAt"`
}

type Vehicle struct {
	ID         string         `json:"id"`
	Tier       string         `json:"tier"`
	Title      string         `json:"title"`
	Color      string         `json:"color"`
	CapacityKg *float64       `json:"capacityKg"`
	Notes      string         `json:"notes"`
	IsActive   bool           `json:"isActive"`
	Photos     []VehiclePhoto `json:"photos"`
	CreatedAt  time.Time      `json:"createdAt"`
	UpdatedAt  time.Time      `json:"updatedAt"`
}

type VehicleInput struct {
	Tier       string
	Title      string
	Color      string
	CapacityKg *float64
	Notes      string
}

const vehicleColumns = `id, tier::text, title, color, capacity_kg::float8, notes, is_active, created_at, updated_at`

func scanVehicle(row pgx.Row) (*Vehicle, error) {
	v := &Vehicle{Photos: []VehiclePhoto{}}
	if err := row.Scan(&v.ID, &v.Tier, &v.Title, &v.Color, &v.CapacityKg, &v.Notes, &v.IsActive, &v.CreatedAt, &v.UpdatedAt); err != nil {
		return nil, err
	}
	return v, nil
}

func attachPhotos(ctx context.Context, pool *pgxpool.Pool, vehicles []*Vehicle) error {
	if len(vehicles) == 0 {
		return nil
	}
	ids := make([]string, 0, len(vehicles))
	byID := make(map[string]*Vehicle, len(vehicles))
	for _, v := range vehicles {
		ids = append(ids, v.ID)
		byID[v.ID] = v
	}
	rows, err := pool.Query(ctx,
		`SELECT vehicle_id, id, url, created_at FROM courier_vehicle_photos
		 WHERE vehicle_id = ANY($1::uuid[]) ORDER BY created_at`, ids)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var vid string
		var p VehiclePhoto
		if err := rows.Scan(&vid, &p.ID, &p.URL, &p.CreatedAt); err != nil {
			return err
		}
		if v := byID[vid]; v != nil {
			v.Photos = append(v.Photos, p)
		}
	}
	return rows.Err()
}

func ListVehicles(ctx context.Context, pool *pgxpool.Pool, courierID string) ([]*Vehicle, error) {
	rows, err := pool.Query(ctx,
		`SELECT `+vehicleColumns+` FROM courier_vehicles WHERE courier_id=$1 ORDER BY is_active DESC, created_at`, courierID)
	if err != nil {
		return nil, err
	}
	out := []*Vehicle{}
	for rows.Next() {
		v, err := scanVehicle(rows)
		if err != nil {
			rows.Close()
			return nil, err
		}
		out = append(out, v)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return out, attachPhotos(ctx, pool, out)
}

func GetVehicle(ctx context.Context, pool *pgxpool.Pool, courierID, vehicleID string) (*Vehicle, error) {
	v, err := scanVehicle(pool.QueryRow(ctx,
		`SELECT `+vehicleColumns+` FROM courier_vehicles WHERE id=$1 AND courier_id=$2`, vehicleID, courierID))
	if err != nil {
		return nil, err
	}
	return v, attachPhotos(ctx, pool, []*Vehicle{v})
}

// EnsureRegisteredVehicle makes the garage's active vehicle match the one the
// courier registered with: registration stores it on the profile only.
func EnsureRegisteredVehicle(ctx context.Context, pool *pgxpool.Pool, courierID string) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if err := lockCourierTx(ctx, tx, courierID); err != nil {
		return err
	}
	var tier, notes, photo string
	err = tx.QueryRow(ctx, `SELECT tier::text, COALESCE(vehicle_notes, ''), COALESCE(NULLIF(vehicle_photo_url, 'draft'), '')
		FROM courier_profiles WHERE user_id=$1`, courierID).Scan(&tier, &notes, &photo)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	} else if err != nil {
		return err
	}
	var id string
	err = tx.QueryRow(ctx, `SELECT id::text FROM courier_vehicles WHERE courier_id=$1 AND tier=$2::courier_tier
		ORDER BY is_active DESC, created_at LIMIT 1`, courierID, tier).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(ctx, `INSERT INTO courier_vehicles (courier_id, tier, title, notes)
			VALUES ($1, $2::courier_tier, $3, $4) RETURNING id::text`, courierID, tier, tierTitle(tier), notes).Scan(&id)
	}
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE courier_vehicles SET is_active=false, updated_at=now()
		WHERE courier_id=$1 AND is_active AND id<>$2`, courierID, id); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE courier_vehicles SET is_active=true, updated_at=now() WHERE id=$1 AND NOT is_active`, id); err != nil {
		return err
	}
	if photo != "" {
		// The first photo is the one copied back to the profile, so a corrected
		// registration photo replaces it.
		tag, err := tx.Exec(ctx, `UPDATE courier_vehicle_photos SET url=$2 WHERE id=(
			SELECT id FROM courier_vehicle_photos WHERE vehicle_id=$1 ORDER BY created_at LIMIT 1)`, id, photo)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			if _, err := tx.Exec(ctx, `INSERT INTO courier_vehicle_photos (vehicle_id, url) VALUES ($1, $2)`, id, photo); err != nil {
				return err
			}
		}
	}
	return tx.Commit(ctx)
}

func tierTitle(tier string) string {
	switch tier {
	case "four_wheel":
		return "گاری"
	case "hand_cart":
		return "چرخ‌دستی"
	case "two_wheel":
		return "دوچرخه"
	}
	return "پیاده"
}

// CreateVehicle adds a vehicle. It is active at once only when the courier has
// none active and it is the kind they are registered for.
func CreateVehicle(ctx context.Context, pool *pgxpool.Pool, courierID string, in VehicleInput) (*Vehicle, error) {
	var id string
	err := pool.QueryRow(ctx, `
		INSERT INTO courier_vehicles (courier_id, tier, title, color, capacity_kg, notes, is_active)
		VALUES ($1, $2::courier_tier, $3, $4, $5, $6,
			NOT EXISTS (SELECT 1 FROM courier_vehicles WHERE courier_id=$1 AND is_active)
			AND EXISTS (SELECT 1 FROM courier_profiles WHERE user_id=$1 AND tier=$2::courier_tier))
		RETURNING id`,
		courierID, in.Tier, in.Title, in.Color, in.CapacityKg, in.Notes).Scan(&id)
	if err != nil {
		return nil, err
	}
	v, err := GetVehicle(ctx, pool, courierID, id)
	if err != nil {
		return nil, err
	}
	if v.IsActive {
		if err := syncProfileVehicle(ctx, pool, courierID, v); err != nil {
			return nil, err
		}
	}
	return v, nil
}

func UpdateVehicle(ctx context.Context, pool *pgxpool.Pool, courierID, vehicleID string, in VehicleInput) (*Vehicle, error) {
	tag, err := pool.Exec(ctx, `
		UPDATE courier_vehicles SET title=$3, color=$4, capacity_kg=$5, notes=$6, updated_at=now()
		WHERE id=$1 AND courier_id=$2`,
		vehicleID, courierID, in.Title, in.Color, in.CapacityKg, in.Notes)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, pgx.ErrNoRows
	}
	v, err := GetVehicle(ctx, pool, courierID, vehicleID)
	if err != nil {
		return nil, err
	}
	if v.IsActive {
		if err := syncProfileVehicle(ctx, pool, courierID, v); err != nil {
			return nil, err
		}
	}
	return v, nil
}

// ActivateVehicle makes this the vehicle the courier works with and mirrors it onto the profile.
func ActivateVehicle(ctx context.Context, pool *pgxpool.Pool, courierID, vehicleID string) (*Vehicle, error) {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	if err := lockCourierTx(ctx, tx, courierID); err != nil {
		return nil, err
	}
	var active bool
	if err := tx.QueryRow(ctx, `SELECT is_active FROM courier_vehicles WHERE id=$1 AND courier_id=$2`, vehicleID, courierID).Scan(&active); err != nil {
		return nil, err
	}
	// An offer was made for the vehicle in use; another one ends it.
	if !active {
		// Registration asks every vehicle but walking for a photo; so does a switch.
		var missingPhoto bool
		if err := tx.QueryRow(ctx, `SELECT v.tier <> 'on_foot'
			AND v.tier IS DISTINCT FROM (SELECT tier FROM courier_profiles WHERE user_id=$2)
			AND NOT EXISTS (SELECT 1 FROM courier_vehicle_photos p WHERE p.vehicle_id=v.id)
			FROM courier_vehicles v WHERE v.id=$1`, vehicleID, courierID).Scan(&missingPhoto); err != nil {
			return nil, err
		}
		if missingPhoto {
			return nil, ErrVehiclePhotoNeeded
		}
		if err := cancelCourierOffersTx(ctx, tx, courierID, ""); err != nil {
			return nil, err
		}
		if _, err := tx.Exec(ctx, `UPDATE courier_profiles SET tier=(SELECT tier FROM courier_vehicles WHERE id=$2), updated_at=now()
			WHERE user_id=$1`, courierID, vehicleID); err != nil {
			return nil, err
		}
	}
	if _, err := tx.Exec(ctx, `UPDATE courier_vehicles SET is_active=false, updated_at=now() WHERE courier_id=$1 AND is_active`, courierID); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `UPDATE courier_vehicles SET is_active=true, updated_at=now() WHERE id=$1`, vehicleID); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	v, err := GetVehicle(ctx, pool, courierID, vehicleID)
	if err != nil {
		return nil, err
	}
	return v, syncProfileVehicle(ctx, pool, courierID, v)
}

func DeleteVehicle(ctx context.Context, pool *pgxpool.Pool, courierID, vehicleID string) error {
	v, err := GetVehicle(ctx, pool, courierID, vehicleID)
	if err != nil {
		return err
	}
	if v.IsActive {
		return ErrVehicleActive
	}
	_, err = pool.Exec(ctx, `DELETE FROM courier_vehicles WHERE id=$1 AND courier_id=$2`, vehicleID, courierID)
	return err
}

func AddVehiclePhoto(ctx context.Context, pool *pgxpool.Pool, courierID, vehicleID, url string) (*Vehicle, error) {
	if _, err := GetVehicle(ctx, pool, courierID, vehicleID); err != nil {
		return nil, err
	}
	if _, err := pool.Exec(ctx, `INSERT INTO courier_vehicle_photos (vehicle_id, url) VALUES ($1, $2)`, vehicleID, url); err != nil {
		return nil, err
	}
	return refreshVehicle(ctx, pool, courierID, vehicleID)
}

func ReplaceVehiclePhoto(ctx context.Context, pool *pgxpool.Pool, courierID, vehicleID, photoID, url string) (*Vehicle, error) {
	tag, err := pool.Exec(ctx, `
		UPDATE courier_vehicle_photos p SET url=$4, created_at=p.created_at
		FROM courier_vehicles v
		WHERE p.id=$3 AND p.vehicle_id=v.id AND v.id=$2 AND v.courier_id=$1`,
		courierID, vehicleID, photoID, url)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, pgx.ErrNoRows
	}
	return refreshVehicle(ctx, pool, courierID, vehicleID)
}

func DeleteVehiclePhoto(ctx context.Context, pool *pgxpool.Pool, courierID, vehicleID, photoID string) (*Vehicle, error) {
	tag, err := pool.Exec(ctx, `
		DELETE FROM courier_vehicle_photos p USING courier_vehicles v
		WHERE p.id=$3 AND p.vehicle_id=v.id AND v.id=$2 AND v.courier_id=$1`,
		courierID, vehicleID, photoID)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, pgx.ErrNoRows
	}
	return refreshVehicle(ctx, pool, courierID, vehicleID)
}

func refreshVehicle(ctx context.Context, pool *pgxpool.Pool, courierID, vehicleID string) (*Vehicle, error) {
	v, err := GetVehicle(ctx, pool, courierID, vehicleID)
	if err != nil {
		return nil, err
	}
	if v.IsActive {
		if err := syncProfileVehicle(ctx, pool, courierID, v); err != nil {
			return nil, err
		}
	}
	return v, nil
}

// syncProfileVehicle keeps courier_profiles (tier, vehicle photo, notes) in step with the active vehicle,
// since matching and KYC review still read those columns.
func syncProfileVehicle(ctx context.Context, pool *pgxpool.Pool, courierID string, v *Vehicle) error {
	var photo *string
	if len(v.Photos) > 0 {
		photo = &v.Photos[0].URL
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if err := lockCourierTx(ctx, tx, courierID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		UPDATE courier_profiles
		SET tier=$2, vehicle_photo_url=COALESCE($3, vehicle_photo_url), vehicle_notes=$4, updated_at=now()
		WHERE user_id=$1`,
		courierID, v.Tier, photo, v.Notes); err != nil {
		return err
	}
	if err := cancelCourierOffersTx(ctx, tx, courierID, v.Tier); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
