#!/usr/bin/env bash
# Kör migrationerna och säkerhetstesterna i en tillfällig Postgres.
set -euo pipefail
cd "$(dirname "$0")/.."
BIN=$(ls -d /usr/lib/postgresql/*/bin | tail -1); DIR=$(mktemp -d); PORT=${PORT:-54999}
AS=(); if [ "$(id -u)" = 0 ]; then chown postgres "$DIR"; AS=(runuser -u postgres --); fi
"${AS[@]}" "$BIN/initdb" -D "$DIR/db" -U postgres -A trust >/dev/null
trap '"${AS[@]}" "$BIN/pg_ctl" -D "$DIR/db" -m immediate stop >/dev/null; rm -rf "$DIR"' EXIT
"${AS[@]}" "$BIN/pg_ctl" -D "$DIR/db" -o "-p $PORT -k $DIR" -l "$DIR/log" -w start >/dev/null
P=(psql -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p "$PORT" -U postgres -o /dev/null)
"${P[@]}" -f tests/supabase-stub.sql
for f in supabase/migrations/*.sql; do "${P[@]}" -f "$f"; done
"${P[@]}" -f tests/security.sql
