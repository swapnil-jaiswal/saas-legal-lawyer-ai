#!/usr/bin/env bash
# Starts the whole bench on PORTBASE..PORTBASE+3:
#
#   PORTBASE      the stand-in services (Anthropic's Messages API, Indian Kanoon's four lookups, and Google's
#                 sign-in: the authorization page, the token address and the revoke address)
#   PORTBASE + 1  the relay (wrangler dev --local: the real router, routes, grants and ledger)
#   PORTBASE + 2  the site (built for this bench alone, served from the bench's own folder)
#   PORTBASE + 3  wrangler's inspector, idle (the bench never opens it)
#
# It waits until all three answer, prints the site's address, and stops everything when it is stopped (Ctrl-C, a
# kill, or a failing wait). Each PORTBASE builds and keeps its own state, so several benches run side by side.
#
# Usage: scripts/testbench/start.sh 5240
#   PORTBASE must be 5240 to 5246, so the whole bench stays in ports 5240 to 5249.
#   TB_STATE_DIR=<dir>  keep the whole bench somewhere else (default ${TMPDIR:-/tmp}/arzi-bench-<PORTBASE>)
#   TB_KEEP_STATE=1     keep an earlier run's ledger and site instead of starting from empty
set -euo pipefail

PORTBASE="${1:-}"
if ! [[ "$PORTBASE" =~ ^[0-9]+$ ]] || [ "$PORTBASE" -lt 5240 ] || [ "$PORTBASE" -gt 5246 ]; then
  echo "usage: $0 PORTBASE   (a whole port number from 5240 to 5246; the bench uses PORTBASE..PORTBASE+3, so it stays in 5240 to 5249)" >&2
  exit 2
fi

REPO="$(cd "$(dirname "$0")/../.." && pwd)"
UP_PORT="$PORTBASE"
RELAY_PORT=$((PORTBASE + 1))
SITE_PORT=$((PORTBASE + 2))
INSPECT_PORT=$((PORTBASE + 3))
RUN_DIR="${TB_STATE_DIR:-${TMPDIR:-/tmp}/arzi-bench-$PORTBASE}"
SITE_URL="http://127.0.0.1:$SITE_PORT"
RELAY_URL="http://127.0.0.1:$RELAY_PORT"

mkdir -p "$RUN_DIR/logs"
if [ "${TB_KEEP_STATE:-0}" != "1" ]; then
  rm -rf "$RUN_DIR/state" "$RUN_DIR/wrangler" "$RUN_DIR/site"
fi
mkdir -p "$RUN_DIR/state"

PIDS=()
cleanup() {
  local status=$?
  trap - EXIT INT TERM
  for pid in "${PIDS[@]:-}"; do
    [ -n "$pid" ] || continue
    kill -TERM "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
  done
  sleep 0.5
  for pid in "${PIDS[@]:-}"; do
    [ -n "$pid" ] || continue
    kill -KILL "-$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null || true
  done
  wait 2>/dev/null || true
  echo "bench on port base $PORTBASE stopped; logs in $RUN_DIR/logs" >&2
  exit "$status"
}
trap cleanup EXIT INT TERM

# Each server in its own session, so stopping it stops the processes it started (workerd under wrangler).
start_bg() {
  local name="$1"
  shift
  setsid "$@" >>"$RUN_DIR/logs/$name.log" 2>&1 &
  PIDS+=("$!")
  echo "  $name started (pid $!)"
}

# Waits for an address to answer 2xx; prints the log's last lines and fails when it does not.
wait_for() {
  local url="$1" name="$2" tries="${3:-240}"
  for _ in $(seq 1 "$tries"); do
    if curl -fsS --max-time 2 "$url" >/dev/null 2>&1; then
      echo "  $name answers on $url"
      return 0
    fi
    sleep 0.25
  done
  echo "$name did not answer on $url; last lines of $RUN_DIR/logs/$name.log:" >&2
  tail -n 20 "$RUN_DIR/logs/$name.log" >&2 || true
  return 1
}

echo "bench: port base $PORTBASE, state $RUN_DIR"

echo "site: building into $RUN_DIR/site with this relay's address baked in (the slow part)"
# Vite takes a lock on the project folder, so two benches starting at once build one after the other.
if command -v flock >/dev/null 2>&1; then
  exec 9>"${TMPDIR:-/tmp}/arzi-bench-build.lock"
  flock 9
fi
if ! ( cd "$REPO/apps/web" && VITE_RELAY_URL="$RELAY_URL" VITE_GOOGLE_CLIENT_ID="bench-client.apps.example" \
    node "$REPO/node_modules/vite/bin/vite.js" build --outDir "$RUN_DIR/site" --emptyOutDir --logLevel warn ) \
    >"$RUN_DIR/logs/site-build.log" 2>&1; then
  echo "the site did not build; last lines of $RUN_DIR/logs/site-build.log:" >&2
  tail -n 30 "$RUN_DIR/logs/site-build.log" >&2
  exit 1
fi
if command -v flock >/dev/null 2>&1; then
  flock -u 9
  exec 9>&-
fi
echo "  site built"

# Made-up secrets for this run only: the Google client secret the relay and the stand-in both know, and a grant
# key of 32 random bytes in base64. They are made here, never written to a file and never printed.
GOOGLE_CLIENT_ID="bench-client.apps.example"
GOOGLE_CLIENT_SECRET="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(24).toString("base64url"))')"
GRANT_KEY="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("base64"))')"

echo "starting the three servers"
start_bg upstream node "$REPO/scripts/testbench/upstream.mjs" --port "$UP_PORT" \
  --client-id "$GOOGLE_CLIENT_ID" --client-secret "$GOOGLE_CLIENT_SECRET"

start_bg relay env CI=1 WRANGLER_SEND_METRICS=false npx wrangler dev \
  --local --config "$REPO/scripts/testbench/wrangler.toml" \
  --ip 127.0.0.1 --port "$RELAY_PORT" --inspector-port "$INSPECT_PORT" \
  --persist-to "$RUN_DIR/wrangler" \
  --var "UPSTREAM_URL:http://127.0.0.1:$UP_PORT" \
  --var "ALLOWED_ORIGINS:$SITE_URL,http://localhost:$SITE_PORT" \
  --var "GOOGLE_CLIENT_ID:$GOOGLE_CLIENT_ID" \
  --var "GOOGLE_CLIENT_SECRET:$GOOGLE_CLIENT_SECRET" \
  --var "GRANT_KEY:$GRANT_KEY"

start_bg site node "$REPO/scripts/testbench/site.mjs" --port "$SITE_PORT" --root "$RUN_DIR/site"

wait_for "http://127.0.0.1:$UP_PORT/health" upstream
wait_for "$RELAY_URL/v1/health" relay 480
wait_for "$SITE_URL/" site

cat <<INFO

bench ready
  site   $SITE_URL
  relay  $RELAY_URL
  state  $RUN_DIR

  the site signs in as testbench-a or testbench-b (approved), or testbench-stranger (signed in, then refused).
  stop it with Ctrl-C. The smoke test: node scripts/testbench/smoke.mjs $SITE_URL
INFO

wait
