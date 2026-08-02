package db

import (
	"context"
	"log"
	"os"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Pool is the shared Postgres connection pool (Supabase Postgres).
var Pool *pgxpool.Pool

// Init opens the pgx pool from DATABASE_URL. If the env var is unset or the
// connection fails, it logs and continues (the API can run without a DB for
// health checks during early scaffolding).
func Init() {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		log.Println("DATABASE_URL not set; DB pool not initialized")
		return
	}
	pool, err := pgxpool.New(context.Background(), dsn)
	if err != nil {
		log.Printf("db: failed to create pool: %v", err)
		return
	}
	if err := pool.Ping(context.Background()); err != nil {
		log.Printf("db: ping failed: %v", err)
		return
	}
	Pool = pool
	log.Println("db: pool connected")
}

// Close releases the pool.
func Close() {
	if Pool != nil {
		Pool.Close()
	}
}
