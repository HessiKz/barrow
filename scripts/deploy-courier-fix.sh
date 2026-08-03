#!/bin/bash
set -euo pipefail
cd /root/papeyk/apps/api && go build -o build/api ./cmd/server
cd /root/papeyk/apps/web
CI=true NEXT_DIST_DIR=.next-build ./node_modules/.bin/next build
rm -rf .next-prev
mv .next .next-prev
mv .next-build .next
systemctl restart barrow-api barrow-web
systemctl is-active barrow-api barrow-web
echo "Deployed. You can stop the KYC sidecar tmux session if desired."
