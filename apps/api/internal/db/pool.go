package db

import (
	"context"
	"log"
	"os"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Pool is the shared Postgres connection pool (Supabase Postgres).
var Pool *pgxpool.Pool

// Init opens the pgx pool from DATABASE_URL. Retries briefly so a race with
// postgres boot (common under systemd) does not leave Pool nil forever.
// Fatals if the DB never becomes reachable — better to restart than serve
// half-broken OTP/login that panics on every verify.
func Init() {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		log.Fatal("DATABASE_URL not set")
	}

	var lastErr error
	for attempt := 1; attempt <= 15; attempt++ {
		cfg, err := pgxpool.ParseConfig(dsn)
		if err != nil {
			log.Fatalf("db: bad DATABASE_URL: %v", err)
		}
		// Gateway verification holds a row lock across a network call, so the
		// pgx default of four connections is too few.
		if cfg.MaxConns < 16 {
			cfg.MaxConns = 16
		}
		pool, err := pgxpool.NewWithConfig(context.Background(), cfg)
		if err != nil {
			lastErr = err
			log.Printf("db: create pool attempt %d/15 failed: %v", attempt, err)
			time.Sleep(time.Duration(attempt) * time.Second)
			continue
		}
		if err := pool.Ping(context.Background()); err != nil {
			lastErr = err
			pool.Close()
			log.Printf("db: ping attempt %d/15 failed: %v", attempt, err)
			time.Sleep(time.Duration(attempt) * time.Second)
			continue
		}
		Pool = pool
		log.Println("db: pool connected")
		return
	}
	log.Fatalf("db: could not connect after retries: %v", lastErr)
}

// Close releases the pool.
func Close() {
	if Pool != nil {
		Pool.Close()
	}
}
