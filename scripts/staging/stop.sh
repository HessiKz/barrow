#!/usr/bin/env bash
# Stop only what start.sh recorded. Postgres stays up unless --db is given.
#   stop.sh <checkout-dir> [--db]
set -euo pipefail
. "$(dirname "$0")/env.sh"
require_checkout "${1:-}"
init_root
running=$(cat "$STAGING_ROOT/pids/checkout" 2>/dev/null || true)
[ -z "$running" ] || [ "$running" = "$CHECKOUT" ] || echo "note: the running servers were started from $running"
for n in web api stub; do stop_one $n; done
rm -f "$STAGING_ROOT/pids/checkout"
bak=$STAGING_ROOT/next-env$(echo "${running:-$CHECKOUT}" | tr / _).bak
if [ -f "$bak" ]; then cp -p "$bak" "${running:-$CHECKOUT}/apps/web/next-env.d.ts"; rm "$bak"; fi
if [ "${2:-}" = --db ]; then as_pg "$PGBIN/pg_ctl" -D "$STAGING_ROOT/pg/data" -w stop; fi
