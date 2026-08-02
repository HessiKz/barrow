package main

import (
	"context"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"runtime"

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
	migrationsDir := filepath.Join(filepath.Dir(baseDir), "..", "internal", "migrations")
	upPath := filepath.Join(migrationsDir, "001_init.up.sql")

	sql, err := os.ReadFile(upPath)
	if err != nil {
		log.Fatalf("read migration: %v", err)
	}

	var count int
	pool.QueryRow(ctx, `SELECT count(*) FROM schema_migrations WHERE version = '001_init'`).Scan(&count)
	if count > 0 {
		fmt.Println("Migration 001_init already applied")
		return
	}

	_, err = pool.Exec(ctx, string(sql))
	if err != nil {
		log.Fatalf("apply migration: %v", err)
	}

	_, err = pool.Exec(ctx, `INSERT INTO schema_migrations (version) VALUES ('001_init')`)
	if err != nil {
		log.Fatalf("record migration: %v", err)
	}

	fmt.Println("Migration 001_init applied successfully")
}
