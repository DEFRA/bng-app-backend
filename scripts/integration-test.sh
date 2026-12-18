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

# The host port Docker picked for a service, from output such as
# 0.0.0.0:49153
host_port() {
  local address
  address="$("${compose[@]}" port "$1" "$2")"
  echo "${address##*:}"
}
db_port="$(host_port postgis 5432)"
azurite_port="$(host_port azurite 10000)"

# Every database and storage setting is given, so none comes from the
# developer's shell, except Azurite's key, which is kept out of the repo (see
# README.md, "Azure blob storage"). Jest reads it from .env, as npm run dev
# does; a setting given here wins over the same one in .env.
DB_HOST=localhost \
  DB_PORT="${db_port}" \
  DB_DATABASE=bng_app_backend \
  DB_USER=bng_app_backend \
  DB_LOCAL_PASSWORD=password \
  DB_IAM_AUTHENTICATION=false \
  DB_SSL=false \
  AZURE_STORAGE_ACCOUNT=devstoreaccount1 \
  AZURE_BLOB_SERVICE_URL="http://localhost:${azurite_port}/devstoreaccount1" \
  TZ=UTC node --env-file-if-exists=.env node_modules/jest/bin/jest.js \
  --runInBand "$@"
