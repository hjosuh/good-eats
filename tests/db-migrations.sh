#!/usr/bin/env bash
# Applies every migration in supabase/migrations to an empty, disposable local PostgreSQL database, then runs
# each tests/db/*.sql check against the result, all inside one transaction that is rolled back.
#
#   tests/db-migrations.sh postgres://localhost/ge_test     (or any psql connection string; default: $DATABASE_URL)
#
# Supabase-only pieces (auth, storage, pg_net, Vault, the realtime publication) are replaced by small stubs
# in tests/db/prelude.sql. Never point this at a real project.
set -euo pipefail
cd "$(dirname "$0")/.."
db="${1:-${DATABASE_URL:-}}"
if [ -z "$db" ]; then
  echo "usage: tests/db-migrations.sh <connection string>" >&2
  exit 2
fi
combined="$(mktemp)"
trap 'rm -f "$combined"' EXIT
{
  cat tests/db/prelude.sql
  for f in supabase/migrations/*.sql; do
    echo "\\echo applying $f"
    # pg_net isn't available outside Supabase; the prelude stubs net.http_post instead.
    sed 's/^create extension if not exists pg_net.*$//' "$f"
  done
  cat tests/db/helpers.sql
  for t in tests/db/test_*.sql; do
    echo "\\echo running $t"
    echo "reset role;"
    cat "$t"
  done
  echo "rollback;"
} > "$combined"
psql "$db" -v ON_ERROR_STOP=1 -q -f "$combined"
echo "all database checks passed"
