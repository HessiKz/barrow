package db

import (
	"context"

	"github.com/barrow/api/internal/types"
	"github.com/jackc/pgx/v5/pgxpool"
)

func GetPublishedTerms(ctx context.Context, pool *pgxpool.Pool, role string) (*types.TermsVersion, error) {
	row := pool.QueryRow(ctx,
		`SELECT id, role, version, content, is_published, published_at, created_by, created_at
		 FROM terms_versions WHERE role=$1 AND is_published=true ORDER BY published_at DESC LIMIT 1`, role)
	t := &types.TermsVersion{}
	err := row.Scan(&t.ID, &t.Role, &t.Version, &t.Content, &t.IsPublished, &t.PublishedAt, &t.CreatedBy, &t.CreatedAt)
	if err != nil {
		return nil, err
	}
	return t, nil
}

func AcceptTerms(ctx context.Context, pool *pgxpool.Pool, userID, versionID, ip string) error {
	_, err := pool.Exec(ctx,
		`INSERT INTO terms_acceptances (user_id, terms_version_id, ip_address) VALUES ($1,$2,$3)`,
		userID, versionID, ip)
	return err
}

func CreateTermsVersion(ctx context.Context, pool *pgxpool.Pool, t *types.TermsVersion) error {
	_, err := pool.Exec(ctx,
		`INSERT INTO terms_versions (role, version, content, created_by) VALUES ($1,$2,$3,$4)`,
		t.Role, t.Version, t.Content, t.CreatedBy)
	return err
}
