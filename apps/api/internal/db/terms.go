package db

import (
	"context"
	"time"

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
		`INSERT INTO terms_acceptances (user_id, terms_version_id, ip_address)
		 SELECT $1,$2,$3::inet WHERE NOT EXISTS (SELECT 1 FROM terms_acceptances WHERE user_id=$1 AND terms_version_id=$2)`,
		userID, versionID, ip)
	return err
}

// TermsAcceptanceState is what one user has accepted of a role's terms.
type TermsAcceptanceState struct {
	At            *time.Time // when the given version was accepted
	LatestVersion *string    // newest version of the role ever accepted
}

func UserTermsAcceptance(ctx context.Context, pool *pgxpool.Pool, userID, versionID, role string) (s TermsAcceptanceState, err error) {
	err = pool.QueryRow(ctx, `SELECT
		(SELECT min(accepted_at) FROM terms_acceptances WHERE user_id=$1 AND terms_version_id=$2),
		(SELECT v.version FROM terms_acceptances a JOIN terms_versions v ON v.id=a.terms_version_id
		  WHERE a.user_id=$1 AND v.role::text=$3 ORDER BY v.published_at DESC NULLS LAST LIMIT 1)`,
		userID, versionID, role).Scan(&s.At, &s.LatestVersion)
	return s, err
}

// TermsPending reports a published version for the role that the user has not accepted.
func TermsPending(ctx context.Context, pool *pgxpool.Pool, userID, role string) (pending bool, err error) {
	err = pool.QueryRow(ctx, `SELECT COALESCE((SELECT NOT EXISTS(
			SELECT 1 FROM terms_acceptances a WHERE a.user_id=$1 AND a.terms_version_id=v.id)
		FROM terms_versions v WHERE v.role::text=$2 AND v.is_published ORDER BY v.published_at DESC LIMIT 1), false)`,
		userID, role).Scan(&pending)
	return pending, err
}
