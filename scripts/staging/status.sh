#!/usr/bin/env bash
# status.sh <checkout-dir>
set -euo pipefail
. "$(dirname "$0")/env.sh"
require_checkout "${1:-}"
init_root
for n in api web stub; do
  if pid_alive $n; then read -r pid _ < "$STAGING_ROOT/pids/$n"; echo "$n: running (pid $pid)"; else echo "$n: stopped"; fi
done
echo "servers started from: $(cat "$STAGING_ROOT/pids/checkout" 2>/dev/null || echo -)"
if psql_staging -d "$DBNAME" -Atc "select 'postgres: up, db '||current_database()||', '||count(*)||' migrations, '||(select count(*) from users)||' users, '||(select count(*) from orders)||' orders' from schema_migrations" 2>/dev/null; then :; else echo "postgres: down or not seeded"; fi
