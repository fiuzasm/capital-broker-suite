#!/usr/bin/env bash
set -euo pipefail

# Prepare a new database project from schema and product catalog only.
repo_dir=$(cd "$(dirname "$0")/.." && pwd)
stack_dir=$(mktemp -d "${TMPDIR:-/tmp}/capital-ci.XXXXXXXX")
cd "$stack_dir"
supabase init >&2
project_id=${stack_dir##*/}
sed -i -E "s/^project_id = .*/project_id = \"$project_id\"/; s/^port = 5432([0-9])/port = 6542\1/; s/^shadow_port = 5432([0-9])/shadow_port = 6542\1/" supabase/config.toml
sed -i -E 's/^enable_confirmations = false/enable_confirmations = true/; s#^site_url = .*#site_url = "http://127.0.0.1:3100"#; s#^additional_redirect_urls = .*#additional_redirect_urls = ["http://127.0.0.1:3100/reset-password"]#' supabase/config.toml
sed -i -E '/^\[auth\.mfa\.totp\]/,/^\[/{ s/^(enroll_enabled|verify_enabled) = false/\1 = true/; }' supabase/config.toml
printf '\n[functions.subscriber-integration]\nverify_jwt = false\n' >> supabase/config.toml
mkdir supabase/migrations
for migration in "$repo_dir"/supabase/migrations/*.sql; do
  filename=${migration##*/}
  case "$filename" in
    20260428180445_*|20260428181246_*|20260428181525_*|20260428181817_*|20260428182303_*|20260428182620_*|20260428182928_*)
      # Historical data-only amendments reference specific people and pre-existing account IDs.
      printf 'SELECT 1; -- historical data-only migration omitted in synthetic environments\n' > "supabase/migrations/$filename"
      ;;
    *) cp "$migration" "supabase/migrations/$filename" ;;
  esac
done
cp -R "$repo_dir/supabase/functions" supabase/
printf '%s\n' "$stack_dir"
