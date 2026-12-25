# Shared settings for the staging scripts. Source it; do not run it.
# Staging only: synthetic data, loopback ports, nothing shared with production.
STAGING_ROOT=${STAGING_ROOT:-/var/tmp/barrow-staging}
PGBIN=/usr/pgsql-16/bin
PGUSER_OS=postgres            # OS user that owns the separate staging cluster
PGPORT_STAGING=55432
API_PORT=18080
WEB_PORT=13000
STUB_PORT=18081
BASE_URL=http://localhost:$WEB_PORT
OTP_CODE=111111
STAGING_PASSWORD=Staging123
HEAVY_LOCK=/tmp/barrow-heavy.lock
SCRIPTS_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)

die() { echo "staging: $*" >&2; exit 1; }

require_checkout() {
  [ -n "${1:-}" ] || die "usage: $0 <checkout-dir>"
  CHECKOUT=$(cd "$1" && pwd) || die "no such directory: $1"
  [ -f "$CHECKOUT/apps/api/go.mod" ] && [ -f "$CHECKOUT/apps/web/package.json" ] || die "$CHECKOUT is not a Barrow checkout"
  [ "$CHECKOUT" != /opt/barrow ] || die "refusing to use the live checkout /opt/barrow"
}

init_root() {
  mkdir -p "$STAGING_ROOT"/{bin,logs,pids,uploads,assets}
  chmod 711 "$STAGING_ROOT"
  local f
  for f in jwt_secret db_password; do
    [ -s "$STAGING_ROOT/$f" ] || (umask 077; head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' > "$STAGING_ROOT/$f")
  done
  JWT=$(cat "$STAGING_ROOT/jwt_secret")
  DBPASS=$(cat "$STAGING_ROOT/db_password")
  # One database and upload directory per checkout: their schemas differ.
  local slug
  slug=$(basename "$CHECKOUT" | tr -c 'a-zA-Z0-9\n' _ | tr A-Z a-z | cut -c1-30)_$(printf %s "$CHECKOUT" | cksum | cut -d' ' -f1)
  DBNAME=barrow_$slug
  UPLOADS=$STAGING_ROOT/uploads/$slug
  DATABASE_URL="postgres://barrow:$DBPASS@127.0.0.1:$PGPORT_STAGING/$DBNAME?sslmode=disable"
  [ -s "$STAGING_ROOT/vapid.env" ] || (umask 077; node -e '
    const e = require("crypto").createECDH("prime256v1"); e.generateKeys();
    console.log("VAPID_PUBLIC_KEY=" + e.getPublicKey("base64url"));
    console.log("VAPID_PRIVATE_KEY=" + e.getPrivateKey("base64url"));' > "$STAGING_ROOT/vapid.env")
  . "$STAGING_ROOT/vapid.env"
}

as_pg() { (cd /var/tmp && runuser -u "$PGUSER_OS" -- "$@"); }

psql_staging() {
  PGPASSWORD=$DBPASS "$PGBIN/psql" -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -p "$PGPORT_STAGING" -U barrow "$@"
}

pg_up() {
  local data=$STAGING_ROOT/pg/data
  if [ ! -f "$data/PG_VERSION" ]; then
    install -d -o "$PGUSER_OS" -m 700 "$STAGING_ROOT/pg"
    install -o "$PGUSER_OS" -m 600 "$STAGING_ROOT/db_password" "$STAGING_ROOT/pg/pwfile"
    as_pg "$PGBIN/initdb" -D "$data" -U barrow --pwfile="$STAGING_ROOT/pg/pwfile" -A scram-sha-256 -E UTF8 --locale=C.UTF-8 >"$STAGING_ROOT/logs/initdb.log"
    rm "$STAGING_ROOT/pg/pwfile"
  fi
  if ! as_pg "$PGBIN/pg_ctl" -D "$data" status >/dev/null 2>&1; then
    as_pg "$PGBIN/pg_ctl" -D "$data" -w -l "$STAGING_ROOT/pg/server.log" -o \
      "-p $PGPORT_STAGING -c listen_addresses=127.0.0.1 -c unix_socket_directories='' -c shared_buffers=64MB -c max_connections=40" start >/dev/null
  fi
}

# Start time of a process. The command name may contain spaces, so cut past it.
proc_start() { sed "s/.*) //" "/proc/$1/stat" 2>/dev/null | awk "{print \$20}"; }

# pid_alive <name>: true when the recorded PID is still the process we started.
pid_alive() {
  local f=$STAGING_ROOT/pids/$1 pid start
  [ -f "$f" ] || return 1
  read -r pid start < "$f"
  [ -r "/proc/$pid/stat" ] && [ "$(proc_start "$pid")" = "$start" ]
}

record_pid() { echo "$2 $(proc_start "$2")" > "$STAGING_ROOT/pids/$1"; }

stop_one() {
  if pid_alive "$1"; then
    local pid; read -r pid _ < "$STAGING_ROOT/pids/$1"
    # start.sh runs each server under setsid, so signal the whole group
    # (next dev forks a worker).
    kill -- "-$pid" 2>/dev/null || kill "$pid"
    for _ in $(seq 50); do pid_alive "$1" || break; sleep 0.1; done
    pid_alive "$1" && { kill -9 -- "-$pid" 2>/dev/null || kill -9 "$pid"; }
    echo "stopped $1 ($pid)"
  fi
  rm -f "$STAGING_ROOT/pids/$1"
}

port_busy() { ss -ltnH "sport = :$1" | grep -q .; }

wait_http() {
  for _ in $(seq 100); do curl -s -o /dev/null --max-time 5 "$1" && return 0; sleep 0.3; done
  return 1
}

# start_api <binary>: run the staging API of $CHECKOUT and record its PID.
start_api() {
  (cd "$CHECKOUT/apps/api" && exec setsid env -i PATH="$PATH" HOME="$STAGING_ROOT" \
  HTTP_PROXY="http://127.0.0.1:$STUB_PORT" HTTPS_PROXY="http://127.0.0.1:$STUB_PORT" NO_PROXY=127.0.0.1,localhost \
  DATABASE_URL="$DATABASE_URL" JWT_SECRET="$JWT" LISTEN_ADDR="127.0.0.1:$API_PORT" UPLOAD_DIR="$UPLOADS" \
  CORS_ALLOWED_ORIGINS="$BASE_URL" OTP_DEV_CODE="$OTP_CODE" OTP_DISABLE_RATE=1 \
  BARROW_ENV=staging MAPS_USER_AGENT=staging-test/1.0 \
  VAPID_PUBLIC_KEY="$VAPID_PUBLIC_KEY" VAPID_PRIVATE_KEY="$VAPID_PRIVATE_KEY" VAPID_SUBJECT=mailto:staging@localhost \
  ZARINPAL_MERCHANT_ID=staging-merchant ZARINPAL_SANDBOX=1 ZARINPAL_LIVE=false ZARINPAL_STARTPAY_BASE="http://127.0.0.1:$STUB_PORT/pg/StartPay" ZARINPAL_API_BASE="http://127.0.0.1:$STUB_PORT" \
  ZARINPAL_CALLBACK_URL="$BASE_URL/payment/callback" "$1") >"$STAGING_ROOT/logs/api.log" 2>&1 < /dev/null &
  record_pid api $!
}
