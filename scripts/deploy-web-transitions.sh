#!/bin/bash
# Deploy the already-built web app (apps/web/.next) and restart production.
set -euo pipefail
cd /root/papeyk/apps/web

if [[ ! -f .next/BUILD_ID ]]; then
  echo "No .next build found. Building…"
  CI=true NEXT_DIST_DIR=.next-build ./node_modules/.bin/next build
  rm -rf .next-prev
  if [[ -d .next ]]; then mv .next .next-prev; fi
  mv .next-build .next
fi

# Confirm transition code is in the build
if ! rg -q 'page-transition-veil' .next/static/chunks/*.js; then
  echo "ERROR: page-transition-veil missing from build. Rebuild required."
  exit 1
fi

echo "Build OK ($(cat .next/BUILD_ID)). Restarting barrow-web…"
sudo systemctl restart barrow-web
sleep 2
sudo systemctl is-active barrow-web

# Smoke check
html=$(curl -sS http://127.0.0.1:3000/)
if echo "$html" | rg -q 'layout-f14caffb00500e5f|page-4718a726603d1def'; then
  echo "LIVE HTML is serving the new build hashes."
else
  echo "WARN: live HTML may still be stale — hard-refresh the browser (Ctrl+Shift+R)."
fi

chunk=$(rg -l 'page-transition-veil' .next/static/chunks/*.js | head -1 | xargs basename)
code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:3000/_next/static/chunks/${chunk}")
echo "Veil chunk ${chunk} → HTTP ${code}"
echo "Done. Open https://ai-barrow.ir and hard-refresh."
