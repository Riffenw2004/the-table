#!/usr/bin/env bash
# Startar provmiljön, kör webbläsartesterna och stänger allt igen. KEY=1 provar vägen genom (en låtsad) Claude.
set -uo pipefail
cd "$(dirname "$0")/.."
LOG=$(mktemp); node tests/stack.mjs >"$LOG" 2>&1 & PID=$!
trap 'kill $PID; wait $PID 2>/dev/null; rm -f "$LOG"' EXIT
for _ in $(seq 60); do grep -q klar "$LOG" && break; sleep .5; done
timeout 80 node tests/e2e.cjs "${1:-shots}"; CODE=$?
grep -v Listening "$LOG" | grep -v klar | head -30
exit $CODE
