#!/usr/bin/env bash
# Run the full scan in chunks, releasing the heavy lock between them.
cd "$(dirname "$0")"
for chunk in '^guest/' '^customer/(dashboard|order)' '^customer/(track|dispute)' '^customer/(wallet|notif|settings|support|terms|register)' \
  '^customer-empty/' '^courier/(home|orders|order-)' '^courier/(radar|history|earnings|notif|profile|about)' \
  '^courier/(settings|vehicle)' '^courier/(support|terms)' '^courier-(cart|bike|foot)/' '^courier-(pending|rejected|review|none|minor)/' \
  '^courier-empty/' '^admin/[^/]*(?<!-desktop)$' '^admin/.*-desktop$' '/state-'; do
  flock /tmp/barrow-heavy.lock node scan.js "${SCAN_ONLY:-$chunk}"
  [ -n "${SCAN_ONLY:-}" ] && break
  sleep 3
done
