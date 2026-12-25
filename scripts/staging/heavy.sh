#!/usr/bin/env bash
# Run one heavy command at a time, first come first served, at low priority.
#   scripts/staging/heavy.sh [-t seconds] command args...
# Default limit 300 s, maximum 900 s. Shares /tmp/barrow-heavy.lock with older callers.
set -u
limit=300
if [ "${1:-}" = "-t" ]; then limit=$2; shift 2; fi
[ $# -gt 0 ] || { echo "usage: heavy.sh [-t seconds] command..." >&2; exit 2; }
[ "$limit" -le 900 ] || limit=900
q=/tmp/barrow-heavy.queue
mkdir -p "$q"
me="$q/$(date +%s%N).$$"
: > "$me"
trap 'rm -f "$me"' EXIT
trap 'exit 130' INT TERM
while :; do
  # A lost ticket (the queue was cleaned) would mean waiting forever.
  [ -e "$me" ] || { mkdir -p "$q"; : > "$me"; }
  first=
  for f in "$q"/*; do
    [ -e "$f" ] || continue
    if kill -0 "${f##*.}" 2>/dev/null; then first=$f; break; fi
    rm -f "$f"
  done
  [ "$first" = "$me" ] && break
  sleep 1
done
flock /tmp/barrow-heavy.lock nice -n 15 timeout -k 10 "$limit" "$@"
