#!/usr/bin/env bash
# Build and migrate, then restart only the staging API. Web, stub and data stay.
#   restart-api.sh <checkout-dir>
# A failed build or migration leaves the running API alone.
set -euo pipefail
. "$(dirname "$0")/env.sh"
require_checkout "${1:-}"
init_root
pg_up

running=$(cat "$STAGING_ROOT/pids/checkout" 2>/dev/null || true)
[ -z "$running" ] || [ "$running" = "$CHECKOUT" ] || die "staging runs $running, not $CHECKOUT"
pid_alive stub || die "the stub is not running; use start.sh"
psql_staging -d "$DBNAME" -Atc 'select 1' >/dev/null 2>&1 || die "no database for this checkout; run reset-seed.sh $CHECKOUT first"

apibin=$STAGING_ROOT/bin/api$(echo "$CHECKOUT" | tr / _)
echo "building and migrating"
(cd "$CHECKOUT/apps/api" && "$SCRIPTS_DIR/heavy.sh" -t 600 env DATABASE_URL="$DATABASE_URL" \
  sh -c 'go build -o "$1.new" ./cmd/server && go run ./cmd/migrate' sh "$apibin") >"$STAGING_ROOT/logs/migrate.log" 2>&1 \
  || die "build or migration failed, see $STAGING_ROOT/logs/migrate.log"
mv "$apibin.new" "$apibin"

stop_one api
port_busy $API_PORT && die "port $API_PORT is in use by another process"
start_api "$apibin"
wait_http "http://127.0.0.1:$API_PORT/ping" || die "api did not come up, see $STAGING_ROOT/logs/api.log"

# setsid may have forked, so record whoever is listening, if it is our binary.
pid=$(ss -ltnpH "sport = :$API_PORT" | sed -n 's/.*pid=\([0-9]*\).*/\1/p' | head -1)
[ -n "$pid" ] && [ "$(readlink "/proc/$pid/exe")" = "$apibin" ] || die "port $API_PORT is not served by $apibin"
record_pid api "$pid"
echo "staging api restarted (pid $pid)"
