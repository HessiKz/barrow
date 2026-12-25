#!/usr/bin/env bash
# Build and start staging API, web and the ZarinPal stub from a checkout.
#   start.sh <checkout-dir>          build, then start
#   SKIP_BUILD=1 start.sh <dir>      reuse the previous build of that checkout
#   DEV=1 start.sh <dir>             web runs `next dev` (hot reload); API is built as usual
set -euo pipefail
. "$(dirname "$0")/env.sh"
require_checkout "${1:-}"
init_root
pg_up

for n in api web stub; do pid_alive $n && die "$n is already running; run stop.sh first"; done
psql_staging -d "$DBNAME" -Atc 'select 1' >/dev/null 2>&1 || die "no database for this checkout; run reset-seed.sh $CHECKOUT first"
for p in $API_PORT $WEB_PORT $STUB_PORT; do port_busy $p && die "port $p is in use by another process"; done

name=$(echo "$CHECKOUT" | tr / _)
apibin=$STAGING_ROOT/bin/api$name
webdir=$CHECKOUT/apps/web
weburl_env=(BARROW_ENV=staging MAPS_USER_AGENT=staging-test/1.0 API_URL="http://127.0.0.1:$API_PORT" JWT_SECRET="$JWT" APP_HOSTS=localhost,127.0.0.1 NEXT_TELEMETRY_DISABLED=1)

if [ "${SKIP_BUILD:-0}" != 1 ]; then
  echo "building api"
  (cd "$CHECKOUT/apps/api" && flock "$HEAVY_LOCK" go build -o "$apibin" ./cmd/server)
  [ "${DEV:-0}" = 1 ] || {
  echo "building web (log: $STAGING_ROOT/logs/web-build.log)"
  # next build rewrites next-env.d.ts; put the checkout's copy back.
  cp -p "$webdir/next-env.d.ts" "$STAGING_ROOT/next-env.d.ts.bak"
  (cd "$webdir" && flock "$HEAVY_LOCK" env "${weburl_env[@]}" NODE_ENV=production NODE_OPTIONS=--max-old-space-size=1536 \
    node node_modules/next/dist/bin/next build > "$STAGING_ROOT/logs/web-build.log" 2>&1) || die "web build failed, see $STAGING_ROOT/logs/web-build.log"
  cp -p "$STAGING_ROOT/next-env.d.ts.bak" "$webdir/next-env.d.ts"
  }
fi
[ -x "$apibin" ] || die "no API build for $CHECKOUT; run without SKIP_BUILD"
[ "${DEV:-0}" = 1 ] || [ -f "$webdir/.next/BUILD_ID" ] || die "no web build for $CHECKOUT; run without SKIP_BUILD"

# The API may reach only public map providers, through the stub's proxy. Code
# that cannot set its User-Agent from MAPS_USER_AGENT would send the project's
# domain to geocoders, so such a checkout gets the router only.
maphosts=routing.openstreetmap.de
grep -rq MAPS_USER_AGENT "$CHECKOUT/apps/api/internal" && maphosts+=,valhalla1.openstreetmap.de,photon.komoot.io,nominatim.openstreetmap.org
setsid env -i PATH="$PATH" node "$SCRIPTS_DIR/stub-zarinpal.js" "$STUB_PORT" "$BASE_URL" "$maphosts" >"$STAGING_ROOT/logs/stub.log" 2>&1 < /dev/null &
record_pid stub $!

start_api "$apibin"

if [ "${DEV:-0}" = 1 ]; then
  # next dev rewrites next-env.d.ts; stop.sh puts this copy back.
  cp -p "$webdir/next-env.d.ts" "$STAGING_ROOT/next-env$name.bak"
  webcmd=(dev); webenv=(); heap=1536
else
  webcmd=(start); webenv=(NODE_ENV=production); heap=512
fi
(cd "$webdir" && exec setsid env -i PATH="$PATH" HOME="$STAGING_ROOT" ${webenv[@]+"${webenv[@]}"} "${weburl_env[@]}" \
  NODE_OPTIONS="--max-old-space-size=$heap --require=$SCRIPTS_DIR/egress-guard.js" \
  node node_modules/next/dist/bin/next "${webcmd[@]}" -H 127.0.0.1 -p "$WEB_PORT") >"$STAGING_ROOT/logs/web.log" 2>&1 < /dev/null &
record_pid web $!

wait_http "http://127.0.0.1:$API_PORT/ping" || die "api did not come up, see $STAGING_ROOT/logs/api.log"
wait_http "http://127.0.0.1:$WEB_PORT/login" || die "web did not come up, see $STAGING_ROOT/logs/web.log"
echo "$CHECKOUT" > "$STAGING_ROOT/pids/checkout"
echo "staging up: $BASE_URL (checkout $CHECKOUT)"
