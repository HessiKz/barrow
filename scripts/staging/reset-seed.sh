#!/usr/bin/env bash
# Drop the staging database, run the checkout's migrations, seed synthetic data.
#   reset-seed.sh <checkout-dir>
set -euo pipefail
. "$(dirname "$0")/env.sh"
require_checkout "${1:-}"
init_root
pg_up

psql_staging -d postgres -qc "DROP DATABASE IF EXISTS $DBNAME WITH (FORCE)" -c "CREATE DATABASE $DBNAME"

echo "migrating (clean database)"
(cd "$CHECKOUT/apps/api" && flock "$HEAVY_LOCK" env DATABASE_URL="$DATABASE_URL" go run ./cmd/migrate) 2>&1 | tee "$STAGING_ROOT/logs/migrate.log" \
  || die "MIGRATION FAILED on a fresh database (real bug), see $STAGING_ROOT/logs/migrate.log"

rm -rf "$UPLOADS"
mkdir -p "$UPLOADS"
psql_staging -d "$DBNAME" -q -v pw="$STAGING_PASSWORD" -f "$SCRIPTS_DIR/seed.sql"
# Rows that need the columns of migrations 019 and 020.
if [ "$(psql_staging -d "$DBNAME" -Atc "select count(*) from information_schema.columns where (table_name,column_name) in (('orders','paid_amount'),('payments','unknown_since'))")" = 2 ]; then
  psql_staging -d "$DBNAME" -q -v pw="$STAGING_PASSWORD" -f "$SCRIPTS_DIR/seed-hardening.sql"
fi
flock "$HEAVY_LOCK" node "$SCRIPTS_DIR/make-media.js" "$CHECKOUT/apps/web" "$STAGING_ROOT" "$UPLOADS"
echo "seeded $DBNAME"
