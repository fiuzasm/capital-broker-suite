#!/usr/bin/env bash
set -euo pipefail

repo_dir=$(cd "$(dirname "$0")/.." && pwd)
stack_dir=$("$repo_dir/scripts/prepare-local-supabase.sh")
cd "$stack_dir"
cleanup() {
  supabase --workdir "$stack_dir" stop --no-backup > "$stack_dir/stop.log" 2>&1 || true
}
trap cleanup EXIT
if ! env -u LOVABLE_API_KEY supabase start --exclude studio,imgproxy,logflare,vector,supavisor,postgres-meta > /dev/null 2> "$stack_dir/start.log"; then
  printf 'Supabase local indisponível. Log local: %s\n' "$stack_dir/start.log" >&2
  exit 1
fi
project_id=${stack_dir##*/}
docker exec -i "supabase_db_$project_id" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 < "$repo_dir/tests/phase1-fixture.sql"
# Read only the public key of this disposable stack. Keep CLI status output out of logs.
public_key=$(supabase status -o env | sed -n 's/^ANON_KEY="\([^"]*\)"$/\1/p')
test -n "$public_key"
cd "$repo_dir"
CAPITAL_TEST_ANON_KEY="$public_key" node --test tests/supabase.integration.mjs
docker exec -i "supabase_db_$project_id" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 < "$repo_dir/tests/phase6-partners.sql"
docker exec -i "supabase_db_$project_id" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 < "$repo_dir/tests/quality-operations.sql"
docker exec -i "supabase_db_$project_id" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 < "$repo_dir/tests/bank-operations.sql"
