#!/usr/bin/env bash
# Build and deploy Barrow (Go API + Next.js web) on this host.
#
#   ./scripts/deploy.sh                 # require a clean git tree
#   ./scripts/deploy.sh --allow-dirty   # deploy the working tree as-is
#
# Nothing is swapped until both builds succeed. Previous artifacts are kept as
# apps/api/build/api.prev and apps/web/.next-prev for a manual rollback.
set -euo pipefail

ROOT=/opt/barrow
API_DIR="$ROOT/apps/api"
WEB_DIR="$ROOT/apps/web"
ALLOW_DIRTY=0

for arg in "$@"; do
  case "$arg" in
    --allow-dirty) ALLOW_DIRTY=1 ;;
    -h|--help) sed -n '2,9p' "$0"; exit 0 ;;
    *) echo "unknown argument: $arg" >&2; exit 2 ;;
  esac
done

log() { printf '\033[1;34m[deploy]\033[0m %s\n' "$*"; }
die() { printf '\033[1;31m[deploy] %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "run as root (systemctl restart needs it)"
[ -d "$ROOT/.git" ] || die "$ROOT is not a git repository"
systemctl is-active --quiet barrow-api || log "warning: barrow-api is not currently active"

if [ "$ALLOW_DIRTY" -eq 0 ]; then
  if [ -n "$(git -C "$ROOT" status --porcelain)" ]; then
    die "working tree is dirty; commit first or pass --allow-dirty"
  fi
fi

log "building Go API"
cd "$API_DIR"
go build -o build/api.new ./cmd/server

log "building Next.js web"
cd "$WEB_DIR"
rm -rf .next-build
NEXT_DIST_DIR=.next-build pnpm build

log "swapping API and web builds"
if [ -x "$API_DIR/build/api" ]; then cp -f "$API_DIR/build/api" "$API_DIR/build/api.prev"; fi
mv -f "$API_DIR/build/api.new" "$API_DIR/build/api"
if [ -d .next ]; then
  rm -rf .next-prev
  mv .next .next-prev
fi
mv .next-build .next
chown -R barrow:barrow .next

log "restarting services"
systemctl restart barrow-api barrow-web

log "waiting for readiness"
deadline=$((SECONDS + 60))
api_ok=0
web_ok=0
while [ "$SECONDS" -lt "$deadline" ]; do
  if [ "$api_ok" -eq 0 ] && curl -fsS -m 2 http://127.0.0.1:8080/api/health >/dev/null 2>&1; then
    api_ok=1
  fi
  if [ "$web_ok" -eq 0 ] && curl -fsS -m 2 -o /dev/null http://127.0.0.1:3000/ 2>/dev/null; then
    web_ok=1
  fi
  [ "$api_ok" -eq 1 ] && [ "$web_ok" -eq 1 ] && break
  sleep 2
done

if [ "$api_ok" -ne 1 ] || [ "$web_ok" -ne 1 ]; then
  echo "--- barrow-api (last 50) ---" >&2
  journalctl -u barrow-api -n 50 --no-pager >&2 || true
  echo "--- barrow-web (last 50) ---" >&2
  journalctl -u barrow-web -n 50 --no-pager >&2 || true
  die "deploy finished but a service did not become ready (api=$api_ok web=$web_ok)"
fi

log "health: $(curl -fsS -m 2 http://127.0.0.1:8080/api/health)"
log "web:    $(curl -s -m 2 -o /dev/null -w '%{http_code}' http://127.0.0.1:3000/) on 127.0.0.1:3000"
log "done. rollback artifacts: apps/api/build/api.prev, apps/web/.next-prev"
