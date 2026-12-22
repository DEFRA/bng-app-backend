#!/bin/bash
# CDP Migration
# New setup file in bng-app-backend: runs the integration tests

# Runs Jest with the services the integration tests need: Azurite and a test
# database. Starts them from compose.yml (changed by compose.test.yml), applies
# changelog/ with Liquibase, boundary data included, runs Jest with any
# arguments given, then removes the services, whether the tests passed or not.
# Each run has its own Compose project and host ports, so several runs can
# happen at once. Run from anywhere; paths are relative to the repository root.
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${repo_root}"

# The process ID makes the project name unique among runs on this machine
compose=(docker compose --project-name "bng-app-backend-test-$$"
  --file compose.yml --file compose.test.yml)

# Also removes the Liquibase image built for this run, which is named after
# the project. A failed clean-up only warns, so it can't turn a passing run
# into a failure
cleanup() {
  "${compose[@]}" down --volumes --remove-orphans --rmi local ||
    echo "Could not remove the test services (Compose project bng-app-backend-test-$$)" >&2
}
trap cleanup EXIT

# Started first, so it has started listening by the time the tests run
"${compose[@]}" up --detach azurite

scripts/unzip-boundary-data.sh
# Starts PostGIS first: Liquibase waits until it is healthy
"${compose[@]}" run --rm liquibase

# The host ports Docker picked, from output such as 0.0.0.0:49153. Each lookup
# is assigned on its own line, so the script stops if it fails
db_address="$("${compose[@]}" port postgis 5432)"
db_port="${db_address##*:}"
azurite_address="$("${compose[@]}" port azurite 10000)"
azurite_port="${azurite_address##*:}"

# Not a secret: every Azurite has this same account key, and Microsoft
# publishes it, so it gives no access to real storage. .gitleaks.toml
# allows it.
# https://learn.microsoft.com/azure/storage/common/storage-connect-azurite#use-a-well-known-storage-account-and-key
azurite_key='Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw=='

# Every database and storage setting is given, so none comes from the
# developer's shell
DB_HOST=localhost \
  DB_PORT="${db_port}" \
  DB_DATABASE=bng_app_backend \
  DB_USER=bng_app_backend \
  DB_LOCAL_PASSWORD=password \
  DB_IAM_AUTHENTICATION=false \
  DB_SSL=false \
  AZURE_STORAGE_ACCOUNT=devstoreaccount1 \
  AZURE_STORAGE_ACCESS_KEY="${azurite_key}" \
  AZURE_BLOB_SERVICE_URL="http://localhost:${azurite_port}/devstoreaccount1" \
  TZ=UTC npx jest --runInBand "$@"
