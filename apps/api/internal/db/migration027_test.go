package db

// Migration 027 up, down and up again. It runs only when
// TEST_MIGRATE_DATABASE_URL points at a disposable database.

import (
	"context"
	"os"
	"path/filepath"
	"sort"
	"testing"

	"github.com/barrow/api/internal/testdb"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestMigration027UpDownUp(t *testing.T) {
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
	apply := func(file string) {
		t.Helper()
		sql, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := pool.Exec(ctx, string(sql)); err != nil {
			t.Fatalf("%s: %v", file, err)
		}
	}
	// What the migration adds, so that down can be compared with before.
	shape := func() (s string) {
		t.Helper()
		if err := pool.QueryRow(ctx, `SELECT string_agg(x, ',' ORDER BY x) FROM (
			SELECT table_name || '.' || column_name AS x FROM information_schema.columns WHERE table_schema='public'
			UNION ALL SELECT indexname FROM pg_indexes WHERE schemaname='public') s`).Scan(&s); err != nil {
			t.Fatal(err)
		}
		return s
	}
	if _, err := pool.Exec(ctx, `DROP SCHEMA public CASCADE; CREATE SCHEMA public`); err != nil {
		t.Fatal(err)
	}
	files, _ := filepath.Glob("../migrations/*.up.sql")
	sort.Strings(files)
	for _, f := range files {
		if filepath.Base(f) < "027" {
			apply(f)
		}
	}
	before := shape()
	apply("../migrations/027_dispatch.up.sql")
	after := shape()
	var mode string
	if err := pool.QueryRow(ctx, `SELECT mode FROM dispatch_config`).Scan(&mode); err != nil || mode != "off" {
		t.Fatal(mode, err)
	}
	apply("../migrations/027_dispatch.up.sql") // again: nothing to do
	apply("../migrations/027_dispatch.down.sql")
	if shape() != before {
		t.Fatal("down left something behind")
	}
	apply("../migrations/027_dispatch.up.sql")
	if shape() != after {
		t.Fatal("up after down differs")
	}
}
