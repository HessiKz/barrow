/**
 * Reserved for a typed database client.
 *
 * The schema and all queries live in the Go API (`apps/api/internal/migrations`
 * and `internal/db`); Postgres is not accessed from TypeScript today. This
 * module exists so the workspace package's `exports` resolve if that changes.
 */
export {};
