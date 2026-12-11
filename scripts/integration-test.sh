#!/bin/bash
# CDP Migration
# New setup file in bng-app-backend: runs the integration tests

# Runs Jest with the services the integration tests need: a test database.
# Starts PostGIS from compose.yml (changed by compose.test.yml), applies
# changelog/ with Liquibase, boundary data included, runs Jest with any
# arguments given, then removes the database, whether the tests passed or not.
# Each run has its own Compose project and host port, so several runs can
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
    echo "Could not remove the test database (Compose project bng-app-backend-test-$$)" >&2
}
trap cleanup EXIT

scripts/unzip-boundary-data.sh
# Starts PostGIS first: Liquibase waits until it is healthy
"${compose[@]}" run --rm liquibase

# The host port Docker picked, from output such as 0.0.0.0:49153
db_address="$("${compose[@]}" port postgis 5432)"
db_port="${db_address##*:}"

# Every database setting is given, so none comes from the developer's shell
DB_HOST=localhost \
  DB_PORT="${db_port}" \
  DB_DATABASE=bng_app_backend \
  DB_USER=bng_app_backend \
  DB_LOCAL_PASSWORD=password \
  DB_IAM_AUTHENTICATION=false \
  DB_SSL=false \
  TZ=UTC npx jest --runInBand "$@"
