package main

import (
	"context"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"
)

func main() {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		log.Fatal("DATABASE_URL not set")
	}

	pool, err := pgxpool.New(context.Background(), dsn)
	if err != nil {
		log.Fatalf("db connect: %v", err)
	}
	defer pool.Close()

	ctx := context.Background()

	_, err = pool.Exec(ctx, `
		CREATE TABLE IF NOT EXISTS schema_migrations (
			version VARCHAR(50) PRIMARY KEY,
			applied_at TIMESTAMPTZ DEFAULT now()
		)
	`)
	if err != nil {
		log.Fatalf("create migrations table: %v", err)
	}

	_, baseDir, _, _ := runtime.Caller(0)
	migrationsDir := filepath.Join(filepath.Dir(baseDir), "..", "..", "internal", "migrations")
	entries, err := os.ReadDir(migrationsDir)
	if err != nil {
		log.Fatalf("read migrations: %v", err)
	}

	var migrationNames []string
	for _, entry := range entries {
		if !entry.IsDir() && strings.HasSuffix(entry.Name(), ".up.sql") {
			migrationNames = append(migrationNames, entry.Name())
		}
	}
	sort.Strings(migrationNames)

	for _, name := range migrationNames {
		version := strings.TrimSuffix(name, ".up.sql")
		var count int
		if err := pool.QueryRow(ctx, `SELECT count(*) FROM schema_migrations WHERE version = $1`, version).Scan(&count); err != nil {
			log.Fatalf("check migration %s: %v", version, err)
		}
		if count > 0 {
			fmt.Printf("Migration %s already applied\n", version)
			continue
		}
		if version == "001_init" {
			var usersTableExists bool
			if err := pool.QueryRow(ctx, `SELECT to_regclass('public.users') IS NOT NULL`).Scan(&usersTableExists); err != nil {
				log.Fatalf("check legacy schema: %v", err)
			}
			if usersTableExists {
				if _, err := pool.Exec(ctx, `INSERT INTO schema_migrations (version) VALUES ($1)`, version); err != nil {
					log.Fatalf("record existing migration %s: %v", version, err)
				}
				fmt.Printf("Migration %s recorded for existing schema\n", version)
				continue
			}
		}

		sql, err := os.ReadFile(filepath.Join(migrationsDir, name))
		if err != nil {
			log.Fatalf("read migration %s: %v", version, err)
		}
		if _, err := pool.Exec(ctx, string(sql)); err != nil {
			log.Fatalf("apply migration %s: %v", version, err)
		}
		if _, err := pool.Exec(ctx, `INSERT INTO schema_migrations (version) VALUES ($1)`, version); err != nil {
			log.Fatalf("record migration %s: %v", version, err)
		}

		fmt.Printf("Migration %s applied successfully\n", version)
	}
}
